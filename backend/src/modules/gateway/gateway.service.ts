import { Injectable, BadRequestException, NotFoundException, Logger } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { Request } from 'express';
import axios, { AxiosRequestConfig } from 'axios';
import { MappingEngine, SchemaDefinition } from '../mappings/mapping.engine';
import { ConnectionsService } from '../connections/connections.service';
import { DatabaseExecutorService } from '../database/database-executor.service';
import { ConnectionRegistryService } from '../database/connection-registry.service';
import { GatewayException } from '../exceptions/gateway.exception';
import { ErrorCode } from '../exceptions/error-codes.enum';
import { ConnectionType, Endpoint, HttpMethod } from '@prisma/client';
import { SchemaField, flattenKeys, inferRequestSchema, generateBodyTemplate, buildSchemaDefinition, parseSchema } from '../../common/schema.utils';
@Injectable()
export class GatewayService {
  private readonly logger = new Logger(GatewayService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly connectionsService: ConnectionsService,
    private readonly dbExecutor: DatabaseExecutorService,
    private readonly dbRegistry: ConnectionRegistryService,
  ) { }

  async processRequestWithEndpoint(gatewayInfo: { fullGatewayPath: string; method: string; integrationName: string }, req: Request) {
    const { fullGatewayPath, method, integrationName } = gatewayInfo;

    // Find matching endpoint + extract path parameters
    const matchResult = await this.findMatchingEndpoint(fullGatewayPath, method);
    if (!matchResult) {
      throw new NotFoundException(`No endpoint matches path: ${fullGatewayPath} (${method})`);
    }

    const { endpoint, pathParams } = matchResult;

    console.log(`[MATCH] ${fullGatewayPath} → ${endpoint.internalPath}`, pathParams);

    if (endpoint.mode !== 'sync') throw new BadRequestException('Invalid endpoint mode (only sync supported here)');

    const conn = endpoint.connection!;
    if (!conn) throw new BadRequestException('Endpoint connection missing');

    let payload = this.getPayload(req, method);
    // Merge path params into payload (for query templating)
    if (pathParams && Object.keys(pathParams).length > 0) {
      payload = { ...payload, ...pathParams };
      console.log(`[GATEWAY ${endpoint.id}] Path params merged into payload:`, pathParams);
    }

    // Skip request validation for testing/debugging
    const skipValidation = req.query.skipValidation === 'true';
    let mappedPayload = payload;

    const requestSchema = parseSchema(endpoint.requestSchema);
    if (requestSchema && !skipValidation) {
      try {
        mappedPayload = MappingEngine.schemaTransform(payload, requestSchema);
        console.log(`[GATEWAY ${endpoint.id}] Transform SUCCESS: mappedKeys=${Object.keys(mappedPayload || {}).length}`);
      } catch (transformError) {
        console.error(`[GATEWAY ${endpoint.id}] Transform FAILED:`, transformError.message);
        mappedPayload = payload; // Fallback
      }
    }

    console.log(`[GATEWAY ${endpoint.id}] FINAL REQUEST PAYLOAD:`, JSON.stringify(mappedPayload)?.slice(0, 500));

    const externalData = await this.executeSync(endpoint, conn, mappedPayload, req.headers as Record<string, string>, pathParams);

    let mappedData = externalData;
    const responseSchema = parseSchema(endpoint.responseSchema);
    if (responseSchema) {
      try {
        this.logger.log(`[${endpoint.id}] Response mapping: ${Object.keys(responseSchema.properties || {}).length} fields`);
        mappedData = Array.isArray(externalData)
          ? MappingEngine.schemaTransformArray(externalData, responseSchema)
          : MappingEngine.schemaTransform(externalData, responseSchema);
      } catch (err) {
        this.logger.error(`[${endpoint.id}] Response transform error: ${err.message}`);
        mappedData = externalData;
      }
    }

    // STRICT OUTPUT filter
    if (endpoint.strictOutput && endpoint.responseSchema) {
      try {
        const schema = parseSchema(endpoint.responseSchema);
        const allowedFields = new Set(Object.keys(schema.properties || {}));
        mappedData = this.filterStrictOutput(mappedData, allowedFields);
      } catch (err) {
        this.logger.error(`[${endpoint.id}] strictOutput error: ${err.message}`);
      }
    }

    return mappedData;
  }

  private async executeSync(
    endpoint: any,
    conn: any,
    mappedPayload: any,
    originalHeaders: Record<string, string>,
    pathParams?: Record<string, string>,
  ): Promise<any> {
    if (conn.type === ConnectionType.database) {
      if (!endpoint.databaseQuery) {
        throw new GatewayException(ErrorCode.MISSING_DB_QUERY, 'Endpoint databaseQuery is required for DATABASE connections');
      }
      const dbType = this.dbRegistry.getDbType(conn.name);
      return this.dbExecutor.execute(conn.name, endpoint.databaseQuery, mappedPayload, dbType);
    }

    const authHeaders = this.connectionsService.buildHeaders(conn);
    let url = `${conn.baseUrl}${endpoint.externalPath || ''}`;

    // Enhanced templating: replace both :param and {param}
    if (pathParams && endpoint.externalPath) {
      Object.entries(pathParams).forEach(([key, value]) => {
        const paramValue = String(value);
        const colonPattern = new RegExp(`:${key}(?=[/\\/?#]|$)`, 'g');
        const bracePattern = new RegExp(`\\{${key}\\}`, 'g');
        url = url.replace(colonPattern, paramValue).replace(bracePattern, paramValue);
      });
    }

    console.log(`[GATEWAY ${endpoint.id}] Templated URL:`, url);

    const requestConfig: AxiosRequestConfig = {
      method: endpoint.method,
      url,
      headers: { ...authHeaders.headers, ...originalHeaders },
      timeout: 15000,
    };

    if (['POST', 'PUT', 'PATCH'].includes(endpoint.method)) {
      requestConfig.data = mappedPayload;
    } else {
      requestConfig.params = mappedPayload;
    }

    try {
      const response = await axios.request(requestConfig);
      return response.data;
    } catch (err: any) {
      throw new BadRequestException(err.response?.data?.message || err.message || 'Gateway Proxy Execution Error');
    }
  }

  private getPayload(req: Request, method: string): any {
    // Exclude skipValidation from query params sent to external API
    const query = { ...req.query };
    if (query.skipValidation) delete query.skipValidation;

    if (['POST', 'PUT', 'PATCH'].includes(method)) return req.body || {};
    if (['GET', 'DELETE'].includes(method)) return query;
    return {};
  }

  private buildSchemaDefinition(schema: SchemaField[]): any {
    const properties: Record<string, any> = {};
    for (const f of schema) {
      properties[f.key] = { source: f.key, type: f.type };
    }
    return { properties, type: 'object' };
  }

  // ── Introspect: works for BOTH REST and DB ───────────────────────────────

  async introspectEndpoint(
    connectionId: string,
    externalPath: string,
    method: string,
    body?: string,
    databaseQuery?: string,
    queryParams?: Record<string, any>,
  ) {
    const conn = await this.prisma.connection.findUnique({ where: { id: connectionId } });
    if (!conn) throw new NotFoundException('Connection not found');

    // ── DB introspect ─────────────────────────────────────────────────────
    if (conn.type === ConnectionType.database) {
      if (!databaseQuery?.trim()) {
        throw new BadRequestException('databaseQuery is required to introspect a database endpoint');
      }
      const dbType = this.dbRegistry.getDbType(conn.name);
      const rows = await this.dbExecutor.execute(conn.name, databaseQuery, queryParams ?? {}, dbType);
      const sample = Array.isArray(rows) && rows.length > 0 ? rows[0] : {};
      const schema = flattenKeys(sample);
      const inferred = buildSchemaDefinition(schema);
      return {
        type: 'database',
        schema,
        schemaDefinition: inferred,
        sample: rows,
        rowCount: rows.length,
        info: `Query executed ✓ — ${Object.keys(sample).length} fields detected from ${rows.length} rows`,
      };

    }

    // ── REST introspect ───────────────────────────────────────────────────
    const authHeaders = this.connectionsService.buildHeaders(conn);
    const url = `${conn.baseUrl}${externalPath.startsWith('/') ? externalPath : '/' + externalPath}`;
    const config: AxiosRequestConfig = {
      method,
      url,
      headers: authHeaders.headers,
      timeout: 10000,
    };
    if (body && ['POST', 'PUT', 'PATCH'].includes(method)) {
      try { config.data = JSON.parse(body); } catch { config.data = body; }
    }

    try {
      const response = await axios.request(config);
      const data = response.data;
      const sample = Array.isArray(data) ? data[0] : data;
      const schema = flattenKeys(sample ?? {});
      const inferred = buildSchemaDefinition(schema);
      return {
        type: 'rest',
        status: response.status,
        schema,
        schemaDefinition: inferred,
        sample: data,
        info: `HTTP ${response.status} ✓ — ${schema.length} fields detected`,
      };

    } catch (err: any) {
      throw new BadRequestException(err.response?.data?.message || err.message || 'Introspection failed');
    }
  }

  /** Convert flat key array → { properties: { key: { source: key, type } } } for MappingEngine */
  // ── Auto-map for gateway endpoint ─────────────────────────────────────────
  /**
   * Given an endpoint with a responseSchema already set (from introspect),
   * and a target field list, generate fuzzy-matched field mappings.
   */
  /**
   * Auto-detect request schema from sample request body JSON for POST/PUT/PATCH endpoints
   */
  async introspectRequestEndpoint(
    connectionId: string,
    externalPath: string,
    method: HttpMethod,
    sampleBodyStr?: string
  ) {
    const conn = await this.prisma.connection.findUnique({ where: { id: connectionId } });
    if (!conn) throw new NotFoundException('Connection not found');

    if (!['POST', 'PUT', 'PATCH'].includes(method)) {
      throw new BadRequestException('Request introspection only for POST/PUT/PATCH methods');
    }

    let sampleBody: any = {};
    if (sampleBodyStr) {
      try {
        sampleBody = JSON.parse(sampleBodyStr);
      } catch (e) {
        throw new BadRequestException('Invalid sampleBody JSON');
      }
    }

    if (Object.keys(sampleBody).length === 0) {
      throw new BadRequestException('Provide sampleBody JSON for schema detection');
    }

    const schema = inferRequestSchema(sampleBody);
    const template = generateBodyTemplate(schema, method);

    // Find/create endpoint (by externalPath + connection)
    let endpoint = await this.prisma.endpoint.findFirst({
      where: {
        connectionId,
        externalPath,
        method,
      }
    });

    if (!endpoint) {
      endpoint = await this.prisma.endpoint.create({
        data: {
          name: `Auto-generated: ${externalPath}`,
          internalPath: `/auto/${externalPath.replace(/[^a-zA-Z0-9]/g, '-')}`,
          connectionId,
          externalPath,
          method,
        }
      });
    }

    // Persist request schema & template
    await this.prisma.endpoint.update({
      where: { id: endpoint.id },
      data: {
        requestSchema: JSON.stringify(schema),
      }
    });

    return {
      type: 'request',
      endpointId: endpoint.id,
      method,
      schema,
      template,
      fieldCount: schema.length,
      info: `Request schema detected ✓ ${schema.length} fields → template generated`,
    };
  }

  async autoMapEndpoint(identifier: string, targetFields?: string[]) {
    const endpoint = await this.prisma.endpoint.findFirst({
      where: {
        OR: [
          { id: identifier },
          { name: identifier },
          { internalPath: identifier }
        ]
      },
      include: { connection: true },
    });
    if (!endpoint) throw new NotFoundException(`Endpoint ${identifier} not found`);

    const conn = endpoint.connection!;

    // Get source fields by introspecting
    let sourceSchema: Array<{ key: string; type: string }> = [];
    if (conn.type === ConnectionType.database) {
      if (!endpoint.databaseQuery) throw new BadRequestException('No databaseQuery set on endpoint');
      const dbType = this.dbRegistry.getDbType(conn.name);
      const rows = await this.dbExecutor.execute(conn.name, endpoint.databaseQuery, {}, dbType);
      const sample = Array.isArray(rows) && rows.length > 0 ? rows[0] : {};
      sourceSchema = flattenKeys(sample);
    } else {
      // For REST, parse responseSchema if already set
      if (endpoint.responseSchema) {
        try {
          const parsed = JSON.parse(typeof endpoint.responseSchema === 'string' ? endpoint.responseSchema : JSON.stringify(endpoint.responseSchema));
          sourceSchema = Array.isArray(parsed) ? parsed : flattenKeys(parsed?.properties ?? parsed);
        } catch { }
      }
    }

    const sourceKeys = sourceSchema.map(f => f.key);

    // If no targetFields provided, just return the source schema (identity mapping)
    const targets = targetFields && targetFields.length > 0 ? targetFields : sourceKeys;

    const normalize = (s: string) => s.toLowerCase().replace(/[_\-.\s]/g, '');
    const fuzzyScore = (a: string, b: string) => {
      const na = normalize(a), nb = normalize(b);
      if (na === nb) return 1;
      if (na.includes(nb) || nb.includes(na)) return 0.8;
      let common = 0;
      for (let i = 0; i < Math.min(na.length, nb.length); i++) {
        if (na[i] !== nb[i]) break;
        common++;
      }
      return common / Math.max(na.length, nb.length);
    };

    const mappings = targets.map((target, idx) => {
      let bestMatch: string | null = null;
      let bestScore = 0;
      for (const src of sourceKeys) {
        const score = fuzzyScore(target, src);
        if (score > bestScore && score >= 0.5) { bestScore = score; bestMatch = src; }
      }
      return { myField: target, sourceField: bestMatch ?? target, transform: 'rename', order: idx, score: bestScore };
    });

    // Build responseSchema from mappings
    const properties: Record<string, any> = {};
    for (const m of mappings) {
      if (m.sourceField) {
        properties[m.myField] = { source: m.sourceField };
      }
    }
    const generatedSchema = { properties };

    return {
      sourceSchema,
      mappings,
      generatedSchema,
      matched: mappings.filter(m => m.score >= 1).length,
      fuzzyMatched: mappings.filter(m => m.score >= 0.5 && m.score < 1).length,
      unmatched: mappings.filter(m => m.score < 0.5).length,
    };
  }

  // ── CRUD ─────────────────────────────────────────────────────────────────

  async createEndpoint(data: Partial<Endpoint>) {
    // Handle pathParams as array of strings or JSON
    if (data.pathParams != null) {
      if (typeof data.pathParams === 'string') {
        const trimmed = data.pathParams.trim();
        if (trimmed) {
          if (trimmed.includes(',')) {
            data.pathParams = trimmed.split(',').map(p => p.trim()).filter(Boolean);
          } else {
            data.pathParams = [trimmed];  // Single param → array
          }
        } else {
          data.pathParams = null;  // empty → null
        }
      }
      // Ensure array/object for Json field
      if (Array.isArray(data.pathParams) && data.pathParams.length === 0) {
        data.pathParams = null;
      }
    }
    const prismaData = {
      ...data,
      connection: data.connectionId ? { connect: { id: data.connectionId } } : undefined,
    };
    // @ts-ignore-next-line - Prisma relation handling
    delete (prismaData as any).connectionId;
    return this.prisma.endpoint.create({
      data: prismaData as any,
      include: { connection: true }
    });
  }

  async updateEndpoint(identifier: string, data: Partial<Endpoint>) {
    // Handle pathParams as array of strings or JSON
    if (data.pathParams != null) {
      if (typeof data.pathParams === 'string') {
        const trimmed = data.pathParams.trim();
        if (trimmed) {
          if (trimmed.includes(',')) {
            data.pathParams = trimmed.split(',').map(p => p.trim()).filter(Boolean);
          } else {
            data.pathParams = [trimmed];  // Single param → array
          }
        } else {
          data.pathParams = null;  // empty → null
        }
      }
      // Ensure array/object for Json field
      if (Array.isArray(data.pathParams) && data.pathParams.length === 0) {
        data.pathParams = null;
      }
    }
    const endpoint = await this.getEndpoint(identifier);
    const prismaData = {
      ...data,
      connection: data.connectionId ? { connect: { id: data.connectionId } } : undefined,
    };
    // @ts-ignore-next-line - Prisma relation handling
    delete (prismaData as any).connectionId;
    return this.prisma.endpoint.update({
      where: { id: endpoint.id },
      data: prismaData as any,
      include: { connection: true }
    });
  }

  async deleteEndpoint(identifier: string) {
    const endpoint = await this.getEndpoint(identifier);
    await this.prisma.endpoint.delete({ where: { id: endpoint.id } });
    return endpoint;
  }

  async listEndpoints() {
    return this.prisma.endpoint.findMany({
      include: { connection: true },
      orderBy: { createdAt: 'desc' },
      where: { mode: 'sync' },
    });
  }

  async listAllEndpoints() {
    return this.prisma.endpoint.findMany({
      include: { connection: true },
      orderBy: { createdAt: 'desc' },
    });
  }

  private async findMatchingEndpoint(fullPath: string, method: string) {
    // 1. Try exact static match FIRST (preserve existing)
    let endpoint = await this.prisma.endpoint.findFirst({
      where: {
        internalPath: fullPath,
        method
      },
      include: { connection: true }
    });
    if (endpoint) {
      return { endpoint, pathParams: {} };
    }

    // 2. Dynamic regex matching
    const candidates = await this.prisma.endpoint.findMany({
      where: {
        mode: 'sync',
        method,
        internalPath: { contains: ':' }  // Only dynamic patterns
      },
      include: { connection: true }
    });

    for (const endpoint of candidates) {
      const pathParams = this.matchPathPatternAdvanced(fullPath, endpoint.internalPath);
      if (pathParams !== null) {
        return { endpoint, pathParams };
      }
    }

    return null;
  }

  private matchPathPatternAdvanced(actualPath: string, patternPath: string): Record<string, string> | null {
    // Normalize paths (remove trailing slash)
    const actual = actualPath.replace(/\/$/, '');
    const pattern = patternPath.replace(/\/$/, '');

    // Convert pattern to regex: /api/:userId/orders → /^\/api\/([^\/]+)\/orders\/?$/
    const regexStr = pattern
      .split('/')
      .map(part => {
        if (part.startsWith(':')) {
          return '([^\/]+)';
        }
        return part.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');  // Escape literals
      })
      .join('\\/');

    const regex = new RegExp(`^${regexStr}$`);
    const match = actual.match(regex);

    if (!match) return null;

    // Extract named params from pattern segments
    const patternParts = pattern.split('/').filter(Boolean);
    const pathParams: Record<string, string> = {};

    patternParts.forEach((part, index) => {
      if (part.startsWith(':')) {
        const paramName = part.slice(1);
        pathParams[paramName] = match[index + 1] || '';
      }
    });

    return pathParams;
  }

  // Helper: filter output to schema-defined fields only
  private filterStrictOutput(data: any, allowedFields: Set<string>): any {
    if (Array.isArray(data)) {
      return data.map(item => {
        const filtered: Record<string, any> = {};
        Object.keys(item || {}).forEach(key => {
          if (allowedFields.has(key)) filtered[key] = item[key];
        });
        return filtered;
      });
    }
    const filtered: Record<string, any> = {};
    Object.keys(data || {}).forEach(key => {
      if (allowedFields.has(key)) filtered[key] = data[key];
    });
    return filtered;
  }

  async getEndpoint(identifier: string) {
    return this.prisma.endpoint.findFirst({
      where: {
        OR: [
          { id: identifier },
          { name: identifier },
          { internalPath: identifier }
        ]
      },
      include: { connection: true }
    });
  }
}

