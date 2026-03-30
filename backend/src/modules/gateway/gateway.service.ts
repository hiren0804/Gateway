import { Injectable, BadRequestException, NotFoundException, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Request } from 'express';
import axios, { AxiosRequestConfig } from 'axios';
import { Endpoint } from './endpoint.entity';
import { Connection, ConnectionType } from '../connections/connection.entity';
import { MappingEngine } from '../mappings/mapping.engine';
import { ConnectionsService } from '../connections/connections.service';
import { DatabaseExecutorService } from '../database/database-executor.service';
import { ConnectionRegistryService } from '../database/connection-registry.service';
import { GatewayException } from '../exceptions/gateway.exception';
import { ErrorCode } from '../exceptions/error-codes.enum';

function flattenKeys(obj: any, prefix = ''): Array<{ key: string; type: string }> {
  if (!obj || typeof obj !== 'object') return [];
  return Object.entries(obj).flatMap(([k, v]) => {
    const fullKey = prefix ? `${prefix}.${k}` : k;
    if (v !== null && typeof v === 'object' && !Array.isArray(v)) {
      return [{ key: fullKey, type: 'object' }, ...flattenKeys(v, fullKey)];
    }
    if (Array.isArray(v)) {
      const sample = v[0];
      const fields: any[] = [{ key: fullKey, type: 'array' }];
      if (sample && typeof sample === 'object') fields.push(...flattenKeys(sample, `${fullKey}[]`));
      return fields;
    }
    return [{ key: fullKey, type: typeof v }];
  });
}

@Injectable()
export class GatewayService {
  private readonly logger = new Logger(GatewayService.name);

  constructor(
    @InjectRepository(Endpoint) private readonly endpointRepo: Repository<Endpoint>,
    @InjectRepository(Connection) private readonly connectionRepo: Repository<Connection>,
    private readonly connectionsService: ConnectionsService,
    private readonly dbExecutor: DatabaseExecutorService,
    private readonly dbRegistry: ConnectionRegistryService,
  ) {}

  async processRequestWithEndpoint(identifier: string, req: Request) {
    const httpMethod = req?.method?.toUpperCase();
    const endpoint = await this.endpointRepo.findOne({
      where: [
        { id: identifier },
        { name: identifier },
        { internalPath: identifier }
      ],
      relations: ['connection'],
    });
    if (!endpoint) throw new NotFoundException(`Endpoint ${identifier} not found`);
    if (endpoint.mode !== 'sync') throw new BadRequestException('Invalid endpoint mode (only sync supported here)');

    const conn = endpoint.connection!;
    if (!conn) throw new BadRequestException('Endpoint connection missing');

    const payload = this.getPayload(req, httpMethod);
    let mappedPayload = payload;
    if (endpoint.requestSchema) {
      mappedPayload = MappingEngine.schemaTransform(payload, endpoint.requestSchema);
    }

    const externalData = await this.executeSync(endpoint, conn, mappedPayload, req.headers as Record<string, string>);

    let mappedData = externalData;
    if (endpoint.responseSchema) {
      try {
        const schemaStr = typeof endpoint.responseSchema === 'string' ? endpoint.responseSchema : JSON.stringify(endpoint.responseSchema);
        const schema = JSON.parse(schemaStr);
        this.logger.log(`[${endpoint.id}] Applying response mapping: schema keys=${Object.keys(schema.properties || schema).length}, externalData keys=${Object.keys(externalData || {}).length}`);
        mappedData = Array.isArray(externalData)
          ? MappingEngine.schemaTransformArray(externalData, schema)
          : MappingEngine.schemaTransform(externalData, schema);
        this.logger.log(`[${endpoint.id}] Mapping applied: result keys=${Object.keys(mappedData).length}`);
      } catch (err) {
        this.logger.error(`[${endpoint.id}] Response schema parse/transform error: ${err.message}. Returning raw externalData. Schema: ${endpoint.responseSchema}`);
        mappedData = externalData;
      }
    } else {
      this.logger.debug(`[${endpoint.id}] No responseSchema - returning raw externalData`);
    }

    // STRICT OUTPUT: filter to only schema defined fields (logged above)
    if (endpoint.strictOutput && endpoint.responseSchema) {
      try {
        const schema = typeof endpoint.responseSchema === 'string' ? JSON.parse(endpoint.responseSchema) : endpoint.responseSchema;
        const allowedFields = new Set(Object.keys((schema as any).properties || {}));
        this.logger.log(`[${endpoint.id}] Applying strictOutput filter: ${allowedFields.size} fields allowed`);
        mappedData = Array.isArray(mappedData) 
          ? mappedData.map(item => {
              const filtered: Record<string, any> = {};
              Object.keys(item || {}).forEach(key => {
                if (allowedFields.has(key)) filtered[key] = item[key];
              });
              return filtered;
            })
          : (() => {
              const filtered: Record<string, any> = {};
              Object.keys(mappedData || {}).forEach(key => {
                if (allowedFields.has(key)) filtered[key] = mappedData[key];
              });
              return filtered;
            })();
      } catch (err) {
        this.logger.error(`[${endpoint.id}] strictOutput schema error: ${err.message}, skipping filter`);
      }
    }

    return mappedData;
  }

  private async executeSync(
    endpoint: Endpoint,
    conn: Connection,
    mappedPayload: any,
    originalHeaders: Record<string, string>,
  ): Promise<any> {
    if (conn.type === ConnectionType.DATABASE) {
      if (!endpoint.databaseQuery) {
        throw new GatewayException(ErrorCode.MISSING_DB_QUERY, 'Endpoint databaseQuery is required for DATABASE connections');
      }
      const dbType = this.dbRegistry.getDbType(conn.name);
      return this.dbExecutor.execute(conn.name, endpoint.databaseQuery, mappedPayload, dbType);
    }

    const authHeaders = this.connectionsService.buildHeaders(conn);
    const url = `${conn.baseUrl}${endpoint.externalPath}`;
    const requestConfig: AxiosRequestConfig = {
      method: endpoint.method,
      url,
      headers: { ...authHeaders },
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
    if (['POST', 'PUT', 'PATCH'].includes(method)) return req.body || {};
    if (['GET', 'DELETE'].includes(method)) return req.query || {};
    return {};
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
    const conn = await this.connectionRepo.findOne({ where: { id: connectionId } });
    if (!conn) throw new NotFoundException('Connection not found');

    // ── DB introspect ─────────────────────────────────────────────────────
    if (conn.type === ConnectionType.DATABASE) {
      if (!databaseQuery?.trim()) {
        throw new BadRequestException('databaseQuery is required to introspect a database endpoint');
      }
      const dbType = this.dbRegistry.getDbType(conn.name);
      const rows = await this.dbExecutor.execute(conn.name, databaseQuery, queryParams ?? {}, dbType);
      const sample = Array.isArray(rows) && rows.length > 0 ? rows[0] : {};
      const schema = flattenKeys(sample);
      const inferred = this.buildSchemaDefinition(schema);
      return {
        type: 'database',
        schema,
        schemaDefinition: inferred,
        sample: rows.slice(0, 3),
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
      headers: { ...authHeaders },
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
      const inferred = this.buildSchemaDefinition(schema);
      return {
        type: 'rest',
        status: response.status,
        schema,
        schemaDefinition: inferred,
        sample: Array.isArray(data) ? data.slice(0, 3) : data,
        info: `HTTP ${response.status} ✓ — ${schema.length} fields detected`,
      };
    } catch (err: any) {
      throw new BadRequestException(err.response?.data?.message || err.message || 'Introspection failed');
    }
  }

  /** Convert flat key array → { properties: { key: { source: key, type } } } for MappingEngine */
  private buildSchemaDefinition(schema: Array<{ key: string; type: string }>) {
    const properties: Record<string, any> = {};
    for (const f of schema) {
      properties[f.key] = { source: f.key, type: f.type };
    }
    return { properties };
  }

  // ── Auto-map for gateway endpoint ─────────────────────────────────────────
  /**
   * Given an endpoint with a responseSchema already set (from introspect),
   * and a target field list, generate fuzzy-matched field mappings.
   */
  async autoMapEndpoint(identifier: string, targetFields?: string[]) {
    const endpoint = await this.endpointRepo.findOne({
      where: [
        { id: identifier },
        { name: identifier },
        { internalPath: identifier }
      ],
      relations: ['connection'],
    });
    if (!endpoint) throw new NotFoundException(`Endpoint ${identifier} not found`);

    const conn = endpoint.connection!;

    // Get source fields by introspecting
    let sourceSchema: Array<{ key: string; type: string }> = [];
    if (conn.type === ConnectionType.DATABASE) {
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
        } catch {}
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
    return this.endpointRepo.save(this.endpointRepo.create(data));
  }

  async updateEndpoint(identifier: string, data: Partial<Endpoint>) {
    const endpoint = await this.getEndpoint(identifier);
    await this.endpointRepo.update(endpoint.id, data);
    return endpoint;
  }

  async deleteEndpoint(identifier: string) {
    const endpoint = await this.getEndpoint(identifier);
    return this.endpointRepo.delete(endpoint.id);
  }

  async listEndpoints() {
    return this.endpointRepo.find({
      relations: ['connection'],
      order: { createdAt: 'DESC' },
      where: { mode: 'sync' },
    });
  }

  async listAllEndpoints() {
    return this.endpointRepo.find({
      relations: ['connection'],
      order: { createdAt: 'DESC' },
    });
  }

  async getEndpoint(identifier: string) {
    return this.endpointRepo.findOne({ 
      where: [
        { id: identifier },
        { name: identifier },
        { internalPath: identifier }
      ], 
      relations: ['connection'] 
    });
  }
}
