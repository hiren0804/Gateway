import { Injectable, BadRequestException, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import axios, { AxiosRequestConfig } from 'axios';
import { MappingsService } from '../mappings/mappings.service';
import { MappingEngine } from '../mappings/mapping.engine';
import { ConnectionsService } from '../connections/connections.service';
import { SourcesService } from '../sources/sources.service';
import { DatabaseExecutorService } from '../database/database-executor.service';
import { ConnectionRegistryService } from '../database/connection-registry.service';
import { ProxyLog } from './proxy-log.entity';
import { Endpoint } from '../gateway/endpoint.entity';
import { Connection, ConnectionType } from '../connections/connection.entity';

export interface ProxyRequestOptions {
  pathOverride?: string;
  path?: string;
  queryParams?: Record<string, any>;
  body?: any;
  headers?: Record<string, string>;
  skipMapping?: boolean;
  rawResponse?: boolean;
}

@Injectable()
export class ProxyService {
  private readonly logger = new Logger(ProxyService.name);
  constructor(
    private readonly mappingsService: MappingsService,
    private readonly connectionsService: ConnectionsService,
    private readonly sourcesService: SourcesService,
    private readonly dbExecutor: DatabaseExecutorService,
    private readonly dbRegistry: ConnectionRegistryService,
    @InjectRepository(ProxyLog) private readonly logRepo: Repository<ProxyLog>,
    @InjectRepository(Endpoint) private readonly endpointRepo: Repository<Endpoint>,
    @InjectRepository(Connection) private readonly connectionRepo: Repository<Connection>,
  ) { }

  // async executeByProfile(profileId: string, options: ProxyRequestOptions = {}) {
  //   const profile = await this.mappingsService.findProfileByIdentifier(profileId); // Supports id/name/internalPath

  //   if (!profile.externalSource) {
  //     throw new BadRequestException('Profile has no external source configured');
  //   }

  //   const source = profile.externalSource;
  //   const conn = source.connection;
  //   const headers = this.connectionsService.buildHeaders(conn);

  //   const context = {
  //     body: options.body ?? {},
  //     query: options.queryParams ?? {},
  //     headers: options.headers ?? {},
  //   };

  //   let extraHeaders: Record<string, string> = {};
  //   try { extraHeaders = source.headers ? this.interpolateObject(JSON.parse(source.headers), context) : {}; } catch { }

  //   let defaultParams: Record<string, any> = {};
  //   try { defaultParams = source.queryParams ? this.interpolateObject(JSON.parse(source.queryParams), context) : {}; } catch { }

  //   const startTime = Date.now();
  //   let externalData: any;
  //   let externalStatus = 0;
  //   let logUrl: string;
  //   let logMethod: string;
  //   let mappingError: string | null = null;

  //   if (conn.type === ConnectionType.DATABASE) {
  //     logMethod = 'QUERY';
  //     logUrl = `db://${conn.name}/${source.name}`;
  //     if (!source.dbQuery) {
  //       throw new BadRequestException('dbQuery is required for database sources');
  //     }

  //     const dbType = this.dbRegistry.getDbType(conn.name);
  //     const requestParams = { ...(options.queryParams ?? {}), ...(options.body ?? {}) };
  //     const params = { ...defaultParams, ...requestParams };
  //     const rawQueryMode = dbType === 'mongodb';

  //     try {
  //       externalData = await this.dbExecutor.execute(conn.name, source.dbQuery, params, dbType, rawQueryMode);
  //       externalStatus = 200;
  //     } catch (err: any) {
  //       this.saveLog({
  //         profileId,
  //         url: logUrl,
  //         method: logMethod,
  //         externalStatus,
  //         latencyMs: Date.now() - startTime,
  //         success: false,
  //         error: err.message,
  //       }).catch(e => this.logger.error('Failed to save DB log', e));
  //       throw new BadRequestException(err.message || 'Database source error');
  //     }
  //   } else {
  //     logMethod = source.method;
  //     const originalUrl = `${conn.baseUrl}${options.pathOverride ?? source.path ?? ''}`;
  //     const url = this.interpolate(originalUrl, context);
  //     logUrl = url;

  //     const requestConfig: AxiosRequestConfig = {
  //       method: source.method,
  //       url,
  //       headers: { ...headers, ...extraHeaders, ...(options.headers ?? {}) },
  //       params: { ...defaultParams, ...(options.queryParams ?? {}) },
  //       timeout: 15000,
  //     };

  //     if (source.bodyTemplate) {
  //       try {
  //         const parsedTemplate = JSON.parse(source.bodyTemplate);
  //         requestConfig.data = this.interpolateObject(parsedTemplate, context);
  //       } catch {
  //         requestConfig.data = this.interpolate(source.bodyTemplate, context);
  //       }
  //     } else if (options.body) {
  //       const mappedBody = MappingEngine.applyReverseMappingProfile(options.body, profile);
  //       requestConfig.data = mappedBody ?? options.body;
  //     }

  //     try {
  //       const response = await axios.request(requestConfig);
  //       externalData = response.data;
  //       externalStatus = response.status;
  //     } catch (err: any) {
  //       externalStatus = err.response?.status ?? 0;
  //       this.saveLog({
  //         profileId, url: logUrl, method: logMethod, externalStatus,
  //         latencyMs: Date.now() - startTime, success: false, error: err.message,
  //       }).catch(e => this.logger.error('Failed to save REST log', e));
  //       throw new BadRequestException(err.response?.data?.message || 'External source error');
  //     }
  //   }
  //   console.log('DEBUG [ProxyService]: Profile:', profile.name, 'Mappings count:', profile.fieldMappings?.length || 0);
  //   console.log('DEBUG [ProxyService]: externalData keys:', Object.keys(externalData || {}));


  //   if (options.rawResponse || options.skipMapping) {
  //     this.saveLog({
  //       profileId, url: logUrl, method: logMethod, externalStatus,
  //       latencyMs: Date.now() - startTime, success: true,
  //     }).catch(e => this.logger.error('Failed to save raw log', e));
  //     return { raw: externalData, mapped: null, profile: profile.name };
  //   }
  //   // this.logger.debug("profile", profile?.name);
  //   // this.logger.debug("externalData", { keys: Object.keys(externalData || {}) });

  //   let mappedData: any;
  //   try {
  //     mappedData = MappingEngine.applyProfileTransform(externalData, profile.fieldMappings || []);
  //     console.log('DEBUG [ProxyService]: mappedData keys:', Object.keys(mappedData || {}));
  //   } catch (err) {
  //     mappingError = err.message;
  //     mappedData = externalData; // Fallback to raw on error
  //   }
  //   // this.logger.debug("mappedData", { keys: Object.keys(mappedData || {}) });
  //   const latencyMs = Date.now() - startTime;
  //   this.saveLog({
  //     profileId, url: logUrl, method: logMethod, externalStatus,
  //     latencyMs, success: !mappingError, error: mappingError,
  //   }).catch(e => this.logger.error('Failed to save mapping log', e));

  //   return {
  //     data: mappedData ?? externalData,
  //     profile: profile.name,
  //     source: source.name,
  //     externalStatus,
  //     latencyMs,
  //     ...(mappingError && { mappingError }),
  //     raw: externalData,
  //     mapped: mappedData,
  //     rowCount: externalData.length,
  //   };
  // }
  async executeByProfile(profileId: string, options: ProxyRequestOptions = {}) {
    const profile = await this.mappingsService.findProfileByIdentifier(profileId); // Supports id/name/internalPath

    if (!profile.externalSource) {
      throw new BadRequestException('Profile has no external source configured');
    }

    const source = profile.externalSource;
    const conn = source.connection;
    const headers = this.connectionsService.buildHeaders(conn);

    const context = {
      body: options.body ?? {},
      query: options.queryParams ?? {},
      headers: options.headers ?? {},
    };

    let extraHeaders: Record<string, string> = {};
    try { extraHeaders = source.headers ? this.interpolateObject(JSON.parse(source.headers), context) : {}; } catch { }

    let defaultParams: Record<string, any> = {};
    try { defaultParams = source.queryParams ? this.interpolateObject(JSON.parse(source.queryParams), context) : {}; } catch { }

    const startTime = Date.now();
    let externalData: any;
    let externalStatus = 0;
    let logUrl: string;
    let logMethod: string;
    let mappingError: string | null = null;

    if (conn.type === ConnectionType.DATABASE) {
      logMethod = 'QUERY';
      logUrl = `db://${conn.name}/${source.name}`;
      if (!source.dbQuery) {
        throw new BadRequestException('dbQuery is required for database sources');
      }

      const dbType = this.dbRegistry.getDbType(conn.name);
      const requestParams = { ...(options.queryParams ?? {}), ...(options.body ?? {}) };
      const params = { ...defaultParams, ...requestParams };
      const rawQueryMode = dbType === 'mongodb';

      try {
        externalData = await this.dbExecutor.execute(conn.name, source.dbQuery, params, dbType, rawQueryMode);
        externalStatus = 200;
      } catch (err: any) {
        this.saveLog({
          profileId,
          url: logUrl,
          method: logMethod,
          externalStatus,
          latencyMs: Date.now() - startTime,
          success: false,
          error: err.message,
        }).catch(e => this.logger.error('Failed to save DB log', e));
        throw new BadRequestException(err.message || 'Database source error');
      }
    } else {
      logMethod = source.method;
      const originalUrl = `${conn.baseUrl}${options.pathOverride ?? source.path ?? ''}`;
      const url = this.interpolate(originalUrl, context);
      logUrl = url;

      const requestConfig: AxiosRequestConfig = {
        method: source.method,
        url,
        headers: { ...headers, ...extraHeaders, ...(options.headers ?? {}) },
        params: { ...defaultParams, ...(options.queryParams ?? {}) },
        timeout: 15000,
      };

      if (source.bodyTemplate) {
        try {
          const parsedTemplate = JSON.parse(source.bodyTemplate);
          requestConfig.data = this.interpolateObject(parsedTemplate, context);
        } catch {
          requestConfig.data = this.interpolate(source.bodyTemplate, context);
        }
      } else if (options.body) {
        const mappedBody = MappingEngine.applyReverseMappingProfile(options.body, profile);
        requestConfig.data = mappedBody ?? options.body;
      }

      try {
        const response = await axios.request(requestConfig);
        externalData = response.data;
        externalStatus = response.status;
      } catch (err: any) {
        externalStatus = err.response?.status ?? 0;
        this.saveLog({
          profileId, url: logUrl, method: logMethod, externalStatus,
          latencyMs: Date.now() - startTime, success: false, error: err.message,
        }).catch(e => this.logger.error('Failed to save REST log', e));
        throw new BadRequestException(err.response?.data?.message || 'External source error');
      }
    }

    console.log('DEBUG [ProxyService]: Profile:', profile.name, 'Mappings count:', profile.fieldMappings?.length || 0);
    console.log('DEBUG [ProxyService]: Profile:', profile.name, 'Mappings count:', profile.fieldMappings?.length || 0);
    console.log('DEBUG [ProxyService]: externalData keys:', Object.keys(externalData || {}));

    if (options.rawResponse || options.skipMapping) {
      this.saveLog({
        profileId, url: logUrl, method: logMethod, externalStatus,
        latencyMs: Date.now() - startTime, success: true,
      }).catch(e => this.logger.error('Failed to save raw log', e));
      return { raw: externalData, mapped: null, profile: profile.name };
    }

    let mappedData: any;
    try {
      mappedData = MappingEngine.applyProfileTransform(externalData, profile.fieldMappings || []);
      console.log('DEBUG [ProxyService]: mappedData keys:', Object.keys(mappedData || {}));
    } catch (err) {
      mappingError = err.message;
      mappedData = externalData; // Fallback to raw on error
    }

    const latencyMs = Date.now() - startTime;
    this.saveLog({
      profileId, url: logUrl, method: logMethod, externalStatus,
      latencyMs, success: !mappingError, error: mappingError,
    }).catch(e => this.logger.error('Failed to save mapping log', e));

    return {
      data: mappedData ?? externalData,
      profile: profile.name,
      source: source.name,
      externalStatus,
      latencyMs,
      ...(mappingError && { mappingError }),
      raw: externalData,
      mapped: mappedData,
      rowCount: Array.isArray(externalData) ? externalData.length : undefined,
    };
  }

  async executeByConnection(connectionId: string, options: ProxyRequestOptions & { path: string; method?: string }) {
    const conn = await this.connectionsService.findOne(connectionId);
    const headers = this.connectionsService.buildHeaders(conn);
    const url = `${conn.baseUrl}${options.path}`;
    const startTime = Date.now();

    try {
      const response = await axios.request({
        method: options.method ?? 'GET',
        url,
        headers: { ...headers, ...(options.headers ?? {}) },
        params: options.queryParams,
        data: options.body,
        timeout: 15000,
      });
      return {
        status: response.status,
        latencyMs: Date.now() - startTime,
        data: response.data,
      };
    } catch (err) {
      throw new BadRequestException(`Proxy error: ${err.message}`);
    }
  }

  async executeByEndpoint(identifier: string, options: ProxyRequestOptions = {}) {
    const endpoint = await this.endpointRepo.findOne({
      where: [
        { id: identifier },
        { name: identifier },
        { internalPath: identifier }
      ],
      relations: ['connection'],
    });
    // this.logger.debug("Endpoint lookup", { identifier });
    if (!endpoint) {
      throw new BadRequestException(`Endpoint ${identifier} not found`);
    }

    const conn = endpoint.connection!;
    if (!conn) {
      throw new BadRequestException('Endpoint connection missing');
    }

    const startTime = Date.now();

    // ── DATABASE endpoint ─────────────────────────────────────────────────────
    if (conn.type === ConnectionType.DATABASE) {
      if (!endpoint.databaseQuery) {
        throw new BadRequestException('databaseQuery is required for DATABASE endpoints');
      }

      const params = { ...(options.queryParams ?? {}), ...(options.body ?? {}) };
      const dbType = this.dbRegistry.getDbType(conn.name);
      const rawQueryMode = dbType === 'mongodb';

      let rows: any[];
      let error: string | null = null;
      try {
        rows = await this.dbExecutor.execute(conn.name, endpoint.databaseQuery, params, dbType, rawQueryMode);
      } catch (err) {
        error = err.message;
        await this.saveLog({
          endpointId: identifier,
          url: `db://${conn.name}`,
          method: 'QUERY',
          externalStatus: 0,
          latencyMs: Date.now() - startTime,
          success: false,
          error,
        }).catch(e => this.logger.error('Endpoint DB error log failed', e));
        throw new BadRequestException(`DB query failed: ${error}`);
      }

      // Apply response schema mapping if present
      let mappedData: any = rows;
      // console.log("mapped", rows)
      if (endpoint.responseSchema) {
        const schema = typeof endpoint.responseSchema === 'string'
          ? JSON.parse(endpoint.responseSchema)
          : endpoint.responseSchema;
        // console.log("schema", schema)
        mappedData = Array.isArray(rows)
          ? MappingEngine.schemaTransformArray(rows, schema)
          : MappingEngine.schemaTransform(rows, schema);
        // console.log("mappedData", mappedData)
      }

      const latencyMs = Date.now() - startTime;
      await this.saveLog({
        endpointId: identifier,
        url: `db://${conn.name}`,
        method: 'QUERY',
        externalStatus: 200,
        latencyMs,
        success: true,
      }).catch(e => this.logger.error('Endpoint DB success log failed', e));

      return {
        endpoint: endpoint.name,
        externalStatus: 200,
        latencyMs,
        raw: rows,
        mapped: mappedData,
        rowCount: rows.length,
      };
    }

    // ── REST endpoint ──────────────────────────────────────────────────────────
    const headers = this.connectionsService.buildHeaders(conn);
    const url = `${conn.baseUrl}${endpoint.externalPath}`;

    const requestConfig: AxiosRequestConfig = {
      method: endpoint.method,
      url,
      headers: { ...headers, ...(options.headers ?? {}) },
      params: options.queryParams ?? {},
      data: options.body,
      timeout: 15000,
    };

    let externalData: any;
    try {
      const response = await axios.request(requestConfig);
      externalData = response.data;
      const latencyMs = Date.now() - startTime;

      await this.saveLog({
        endpointId: identifier,
        url,
        method: endpoint.method,
        externalStatus: response.status,
        latencyMs,
        success: true,
      }).catch(e => this.logger.error('Endpoint REST success log failed', e));

      let mappedData = externalData;
      if (endpoint.responseSchema) {
        const schema = typeof endpoint.responseSchema === 'string'
          ? JSON.parse(endpoint.responseSchema)
          : endpoint.responseSchema;
        // console.log("schema", schema)
        mappedData = Array.isArray(externalData)
          ? MappingEngine.schemaTransformArray(externalData, schema)
          : MappingEngine.schemaTransform(externalData, schema);
      }
      // console.log("MD", mappedData)

      return {
        endpoint: endpoint.name,
        externalStatus: response.status,
        latencyMs,
        raw: externalData,
        mapped: mappedData,
      };
    } catch (err: any) {
      const latencyMs = Date.now() - startTime;
      const externalStatus = err.response?.status ?? 0;

      await this.saveLog({
        endpointId: identifier,
        url,
        method: endpoint.method,
        externalStatus,
        latencyMs,
        success: false,
        error: err.message,
      }).catch(e => this.logger.error('Endpoint REST error log failed', e));

      throw new BadRequestException(`Endpoint execution failed: ${err.response?.data?.message || err.message}`);
    }
  }

  async test(type: 'profile' | 'endpoint' | 'connection', identifier: string, options: ProxyRequestOptions = {}) {
    const startTime = performance.now();
    let result: any;
    try {
      switch (type) {
        case 'profile':
          result = await this.executeByProfile(identifier, options);
          break;
        case 'endpoint':
          result = await this.executeByEndpoint(identifier, options);
          break;
        case 'connection':
          if (!options?.path) {
            throw new BadRequestException('path required for connection tests');
          }
          result = await this.executeByConnection(identifier, options as any);
          break;
        default:
          throw new BadRequestException(`Unknown test type: ${type}`);
      }
      return {
        success: (result.externalStatus >= 200 && result.externalStatus < 400) && !result?.mappingError,
        status: result.externalStatus || 200,
        latencyMs: Math.round(result.latencyMs || (performance.now() - startTime)),
        data: result.mapped || result.raw || result.data,
        ...(result.profile && { profile: result.profile }),
        ...(result.endpoint && { endpoint: result.endpoint }),
        ...(result.source && { source: result.source }),
      };
    } catch (err: any) {
      const latencyMs = Math.round(performance.now() - startTime);
      return {
        success: false,
        status: 0,
        latencyMs,
        error: err.message,
        data: null,
      };
    }
  }

  getLogs(profileId?: string) {
    return this.logRepo.find({
      where: profileId ? { profileId } : {},
      order: { createdAt: 'DESC' },
      take: 100,
    });
  }

  private saveLog(data: Partial<ProxyLog>) {
    return this.logRepo.save(this.logRepo.create(data));
  }

  private interpolate(template: string, context: any): string {
    if (typeof template !== 'string') return template;
    const exactMatch = template.match(/^\{([\w.\[\]]+)\}$/);
    if (exactMatch) {
      const val = MappingEngine.getNestedValue(context, exactMatch[1]);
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
      for (const key of Object.keys(obj)) {
        result[key] = this.interpolateObject(obj[key], context);
      }
      return result;
    }
    return obj;
  }
}
