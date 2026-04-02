import { Injectable, BadRequestException, Logger } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { MappingsService } from '../mappings/mappings.service';
import { ConnectionsService } from '../connections/connections.service';
import { MappingEngine } from '../mappings/mapping.engine';
import { ProxyExecutionEngine, MappingConfig, ProxyConfig } from './proxy-execution.engine';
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
  pathParams?: Record<string, any>;
  pathParamValues?: string[];
}

@Injectable()
export class ProxyService {
  private readonly logger = new Logger(ProxyService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly mappingsService: MappingsService,
    private readonly connectionsService: ConnectionsService,
    private readonly executionEngine: ProxyExecutionEngine,
  ) { }

  async executeByProfile(profileId: string, options: ProxyRequestOptions = {}) {
    const profile = await this.mappingsService.findProfileByIdentifier(profileId);
    if (!profile.externalSource) {
      throw new BadRequestException('Profile has no external source configured');
    }

    const source = profile.externalSource;
    const conn = source.connection!;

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
      data: options.body
        ? MappingEngine.applyReverseMappingProfile(options.body, profile) ?? options.body
        : undefined,
      dbQuery: source.dbQuery,
      ...(source.bodyTemplate && {
        data: this.interpolateObject(JSON.parse(source.bodyTemplate), interpContext),
      }),
    };

    const mappingConfig: MappingConfig = {
      fieldMappings: profile.fieldMappings || [],
      strictMode: profile.strictMode ?? false,
      responseRootPath: profile.responseRootPath,
      myResponseRootPath: profile.myResponseRootPath,
    };

    const result = await this.executionEngine.execute(
      conn,
      config,
      { identifier: profileId, logType: 'profile', profileId },
      mappingConfig,
      options.rawResponse || options.skipMapping,
    );

    const success = result.success && !result.mappingError;
    return {
      success,
      data: success ? result.data : [],
      message: success
        ? 'Success'
        : result.mappingError
        ?? result.data?.message        // normalized error from external API
        ?? `Error: ${result.externalStatus}`,
    };
  }

  async executeByEndpoint(identifier: string, options: ProxyRequestOptions = {}) {
    const endpoint = await this.prisma.endpoint.findFirst({
      where: { OR: [{ id: identifier }, { name: identifier }, { internalPath: identifier }] },
      include: { connection: true },
    });

    if (!endpoint) throw new BadRequestException(`Endpoint ${identifier} not found`);
    if (!endpoint.connection) throw new BadRequestException('Endpoint connection missing');

    const conn = endpoint.connection!;
    const externalPath = this.replacePathParams(
      endpoint.externalPath || '',
      endpoint.pathParams,
      options.pathOverride,
      options,
    );

    const config: ProxyConfig = {
      method: endpoint.method,
      url: `${conn.baseUrl}${externalPath}`,
      headers: options.headers,
      params: options.queryParams ?? {},
      data: options.body,
      dbQuery: endpoint.databaseQuery,
      responseSchema: endpoint.responseSchema
        ? (typeof endpoint.responseSchema === 'string' || typeof endpoint.responseSchema === 'object'
          ? endpoint.responseSchema
          : undefined)
        : undefined,
    };
    // console.log(config);

    const mappingConfig: MappingConfig = {
      responseSchema: config.responseSchema,
    };

    const result = await this.executionEngine.execute(
      conn,
      config,
      { identifier, logType: 'endpoint', endpointId: identifier },
      mappingConfig,
    );
    console.log("res", result);

    const success = result.success;
    return {
      success,
      data: success ? result.data ? result.data : result.raw : [],
      message: success
        ? result.data?.message || 'Success'
        : result?.raw?.message             // normalized error from external API
        ?? `Error: ${result.externalStatus}`,
    };
  }

  async executeByConnection(connectionId: string, options: ProxyRequestOptions & { path: string }) {
    const conn = await this.connectionsService.findOne(connectionId);
    if (!options.path) throw new BadRequestException('path required');

    const config: ProxyConfig = {
      method: options.method ?? 'GET',
      url: `${conn.baseUrl}${options.path}`,
      headers: options.headers,
      params: options.queryParams,
      data: options.body,
    };

    const result = await this.executionEngine.execute(
      conn,
      config,
      { identifier: connectionId, logType: 'connection', connectionId },
    );

    const success = result.success;
    return {
      success,
      data: success ? result.data : [],
      message: success
        ? 'Success'
        : result.data?.message             // normalized error from external API
        ?? `Error: ${result.externalStatus}`,
    };
  }

  async test(type: 'profile' | 'endpoint' | 'connection', identifier: string, options: ProxyRequestOptions = {}) {
    try {
      let result: any;
      switch (type) {
        case 'profile': result = await this.executeByProfile(identifier, options); break;
        case 'endpoint': result = await this.executeByEndpoint(identifier, options); break;
        case 'connection':
          if (!options.path) throw new BadRequestException('path required for connection tests');
          result = await this.executeByConnection(identifier, options as any);
          break;
        default: throw new BadRequestException(`Unknown test type: ${type}`);
      }

      return result;

    } catch (err: any) {
      return { success: false, data: null, message: err.message, status: 0, latencyMs: 0 };
    }
  }

  async generateSchema(type: 'profile' | 'endpoint' | 'connection', identifier: string, options: ProxyRequestOptions = {}) {
    const testResult = await this.test(type, identifier, { ...options, skipMapping: true });

    if (!testResult.success || !testResult.data) {
      throw new BadRequestException(`Test failed: ${(testResult as any).message}`);
    }

    const flatSchema: SchemaField[] = inferRequestSchema(testResult.data);
    const schemaDefinition = buildSchemaDefinition(flatSchema);
    const method = options.method || 'GET';
    const requestTemplate = ['POST', 'PUT', 'PATCH'].includes(method)
      ? generateBodyTemplate(flatSchema, method as any)
      : null;

    return {
      success: true,
      flatSchema,
      schemaDefinition,
      requestTemplate,
      sampleData: Array.isArray(testResult.data) ? testResult.data.slice(0, 3) : testResult.data,
      fieldCount: flatSchema.length,
      info: `${flatSchema.length} fields inferred`,
    };
  }

  async getLogs(profileId?: string) {
    return this.prisma.proxyLog.findMany({
      where: profileId ? { profileId } : {},
      orderBy: { createdAt: 'desc' },
      take: 100,
    });
  }

  private replacePathParams(path: string, endpointPathParams: any, pathOverride?: string, options?: ProxyRequestOptions): string {
    if (!pathOverride && !endpointPathParams) return path;

    let paramNames: string[] = [];
    if (Array.isArray(endpointPathParams)) paramNames = endpointPathParams;
    else if (typeof endpointPathParams === 'string') paramNames = [endpointPathParams];
    else if (endpointPathParams?.params && Array.isArray(endpointPathParams.params)) paramNames = endpointPathParams.params;

    const namedParams = options?.pathParams || {};

    if (pathOverride) {
      const baseSegments = path.split('/').filter(Boolean);
      const overrideSegments = pathOverride.split('/').filter(Boolean);
      const resultSegments = baseSegments.map((seg, i) => {
        if (seg.startsWith(':') && paramNames[i] && overrideSegments[i]) return overrideSegments[i];
        if (seg.startsWith(':') && seg.slice(1) in namedParams) return String(namedParams[seg.slice(1)]);
        return seg;
      });
      return '/' + resultSegments.join('/');
    }

    let finalPath = path;
    for (const [key, value] of Object.entries(namedParams)) {
      finalPath = finalPath.replace(new RegExp(`:${key}|\\{${key}\\}`, 'g'), String(value));
    }
    return finalPath;
  }

  private interpolate(template: string, context: any): string {
    if (typeof template !== 'string') return template;
    const exact = template.match(/^\{([\w.\[\]]+)\}$/);
    if (exact) {
      const val = MappingEngine.getNestedValue(context, exact[1]);
      return val !== undefined ? val : template;
    }
    return template.replace(/\{([\w.\[\]]+)\}/g, (match, key) => {
      const val = MappingEngine.getNestedValue(context, key);
      return val !== undefined ? String(val) : match;
    });
  }

  private interpolateObject(obj: any, context: any): any {
    if (!obj) return obj;
    if (typeof obj === 'string') return this.interpolate(obj, context);
    if (Array.isArray(obj)) return obj.map(item => this.interpolateObject(item, context));
    if (typeof obj === 'object') {
      const result: any = {};
      for (const key of Object.keys(obj)) result[key] = this.interpolateObject(obj[key], context);
      return result;
    }
    return obj;
  }
}