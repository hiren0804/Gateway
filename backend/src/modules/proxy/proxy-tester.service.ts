import { Injectable, BadRequestException } from '@nestjs/common';

import { MappingsService } from '../mappings/mappings.service';

import { ProxyExecutionEngine, type ProxyExecutionResult, type ProxyConfig, type ExecutionContext } from './proxy-execution.engine';
import { ConnectionsService } from '../connections/connections.service';
import { SourcesService } from '../sources/sources.service';

import { MappingEngine } from '../mappings/mapping.engine';
import { PrismaService } from '../../prisma/prisma.service';
import { inferRequestSchema, generateBodyTemplate, SchemaField, buildSchemaDefinition } from '../../common/schema.utils';

export interface ProxyRequestOptions {
  pathOverride?: string;
  path?: string;
  queryParams?: Record<string, any>;
  body?: any;
  headers?: Record<string, string>;
  skipMapping?: boolean;
  rawResponse?: boolean;
  method?: string;
}

@Injectable()
export class ProxyTesterService {
  constructor(
    private readonly mappingsService: MappingsService,
    private readonly connectionsService: ConnectionsService,
    private readonly sourcesService: SourcesService,
    private readonly executionEngine: ProxyExecutionEngine,
    private readonly prisma: PrismaService,
  ) { }

  async executeByProfile(profileId: string, options: ProxyRequestOptions = {}) {
    const profile = await this.mappingsService.findProfileByIdentifier(profileId);
    if (!profile.externalSource) {
      throw new BadRequestException('Profile has no external source configured');
    }

    const source = profile.externalSource;
    const conn = source.connection!;
    const { headers: authHeaders } = this.connectionsService.buildHeaders(conn, options.headers ?? {});

    const context = {
      identifier: profileId,
      logType: 'profile' as const,
      profileId,
    };

    // Interpolation context
    const interpContext = {
      body: options.body ?? {},
      query: options.queryParams ?? {},
      headers: options.headers ?? {},
    };

    let extraHeaders: Record<string, string> = {};
    try { extraHeaders = source.headers ? this.interpolateObject(JSON.parse(source.headers), interpContext) : {}; } catch { }

    let defaultParams: Record<string, any> = {};
    try { defaultParams = source.queryParams ? this.interpolateObject(JSON.parse(source.queryParams), interpContext) : {}; } catch { }

    const config: ProxyConfig = {
      method: source.method,
      url: this.interpolate(`${conn.baseUrl}${options.pathOverride ?? source.path ?? ''}`, interpContext),
      headers: extraHeaders,
      params: { ...defaultParams, ...(options.queryParams ?? {}) },
      data: options.body ? MappingEngine.applyReverseMappingProfile(options.body, profile) ?? options.body : undefined,
      dbQuery: source.dbQuery,
      ...(source.bodyTemplate && {
        data: this.interpolateObject(JSON.parse(source.bodyTemplate), interpContext),
      }),
    };

    const result = await this.executionEngine.execute(conn, config, context, profile, options.rawResponse || options.skipMapping);

    return {
      profile: profile.name,
      source: source.name,
      ...result,
      raw: result.raw,
      mapped: result.mapped ?? null,
      mappingError: result.mappingError,
    };
  }

  async executeByConnection(connectionId: string, options: ProxyRequestOptions & { path: string; method?: string }) {
    const conn = await this.connectionsService.findOne(connectionId);
    if (!options.path) throw new BadRequestException('path required');

    const { headers: authHeaders } = this.connectionsService.buildHeaders(conn, options.headers ?? {});
    const context = {
      identifier: connectionId,
      logType: 'connection' as const,
      connectionId,
    };

    const config: ProxyConfig = {
      method: options.method ?? 'GET',
      url: `${conn.baseUrl}${options.path}`,
      headers: options.headers,
      params: options.queryParams,
      data: options.body,
    };

    const result = await this.executionEngine.execute(conn, config, context);

    return {
      ...result,
      data: result.mapped || result.raw, // compatibility
    };
  }

  async executeByEndpoint(identifier: string, options: ProxyRequestOptions = {}) {
    const endpoint = await this.prisma.endpoint.findFirst({
      where: {
        OR: [{ id: identifier }, { name: identifier }, { internalPath: identifier }],
      },
      include: {
        connection: true
      }
    });
    if (!endpoint) {
      throw new BadRequestException(`Endpoint ${identifier} not found`);
    }
    if (!endpoint.connection) {
      throw new BadRequestException('Endpoint connection missing');
    }

    const conn = endpoint.connection!;
    const context = {
      identifier,
      logType: 'endpoint' as const,
      endpointId: identifier,
    };

    const config: ProxyConfig = {
      method: endpoint.method,
      url: `${conn.baseUrl}${endpoint.externalPath}`,
      params: options.queryParams,
      data: options.body,
      headers: options.headers,
      dbQuery: endpoint.databaseQuery,
      responseSchema: typeof endpoint.responseSchema === 'string' || typeof endpoint.responseSchema === 'object' ? endpoint.responseSchema : undefined,
    };

    const result = await this.executionEngine.execute(conn, config, context);

    return {
      endpoint: endpoint.name,
      rowCount: Array.isArray(result.raw) ? result.raw.length : undefined,
      ...result,
      raw: result.raw,
      mapped: result.mapped,
    };
  }

  // ✅ NEW: Generate schema by running test + schema inference
  async generateSchema(
    type: 'profile' | 'endpoint' | 'connection',
    identifier: string,
    options: ProxyRequestOptions = {}
  ) {
    // Run test to get real response data
    const testResult = await this.test(type, identifier, { ...options, skipMapping: true });
    console.log(testResult);


    if (!testResult.success || !testResult.data) {
      throw new BadRequestException(`Test failed: ${testResult.message}`);
    }

    const responseData = testResult.data;

    // Infer flat schema fields
    const flatSchema: SchemaField[] = inferRequestSchema(responseData);

    // Generate JSON Schema definition for MappingEngine
    const schemaDefinition = buildSchemaDefinition(flatSchema);

    // Generate editable request template (for POST/PUT/PATCH)
    const method = options.method || 'GET';
    const requestTemplate = ['POST', 'PUT', 'PATCH'].includes(method)
      ? generateBodyTemplate(flatSchema, method as any)
      : null;

    return {
      success: true,
      flatSchema,  // [{key: 'user.name', type: 'string'}]
      schemaDefinition,  // {properties: { 'user.name': {source: 'user.name', type: 'string'} }}
      requestTemplate,
      sampleData: Array.isArray(responseData) ? responseData.slice(0, 3) : responseData,
      fieldCount: flatSchema.length,
      info: `${flatSchema.length} fields inferred from ${Array.isArray(responseData) ? responseData.length : 1} row(s)`,
    };
  }

  async test(type: 'profile' | 'endpoint' | 'connection', identifier: string, options: ProxyRequestOptions = {}) {
    try {
      let result: any;
      switch (type) {
        case 'profile':
          result = await this.executeByProfile(identifier, options);
          break;
        case 'endpoint':
          result = await this.executeByEndpoint(identifier, options);
          break;
        case 'connection':
          if (!options.path) throw new BadRequestException('path required for connection tests');
          result = await this.executeByConnection(identifier, options as any);
          break;
        default:
          throw new BadRequestException(`Unknown test type: ${type}`);
      }

      return {
        success: (result.externalStatus >= 200 && result.externalStatus < 400) && !result?.mappingError,
        data: result.mapped || result.raw || result.data || null,
        latencyMs: result.latencyMs,
        status: result.externalStatus || 200,
        externalStatus: result.externalStatus,
        ...(result.profile && { profile: result.profile }),
        ...(result.endpoint && { endpoint: result.endpoint }),
        ...(result.source && { source: result.source }),
      };
    } catch (err: any) {
      return {
        success: false,
        data: null,
        message: err.message,
        status: 0,
        latencyMs: 0,
      };
    }
  }

  async getLogs(profileId?: string) {
    return this.prisma.proxyLog.findMany({
      where: profileId ? { profileId } : {},
      orderBy: { createdAt: 'desc' },
      take: 100,
    });
  }

  private interpolate(template: string, context: any): string {
    if (typeof template !== 'string') return template;
    return template.replace(/\{([\w.\[\]]+)\}/g, (match, key) => {
      const val = MappingEngine.getNestedValue(context, key);
      return val !== undefined ? String(val) : match;
    });
  }

  private interpolateObject(obj: any, context: any): any {
    if (Array.isArray(obj)) return obj.map(item => this.interpolateObject(item, context));
    if (typeof obj === 'object' && obj !== null) {
      const result: any = {};
      for (const key of Object.keys(obj)) {
        result[key] = this.interpolateObject(obj[key], context);
      }
      return result;
    }
    return this.interpolate(obj as string, context);
  }
}

