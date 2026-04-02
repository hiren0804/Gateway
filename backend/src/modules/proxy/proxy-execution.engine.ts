import { Injectable, Logger } from '@nestjs/common';
import axios, { AxiosRequestConfig } from 'axios';
import { ConnectionRegistryService } from '../database/connection-registry.service';
import { DatabaseExecutorService } from '../database/database-executor.service';
import { ConnectionsService } from '../connections/connections.service';
import { MappingEngine } from '../mappings/mapping.engine';
import { Connection, FieldMapping, ProxyLog, ConnectionType } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';

export interface ProxyExecutionResult {
  success: boolean;
  data: any;
  raw: any;
  mapped?: any;
  mappingError?: string;
  externalStatus: number;
  latencyMs: number;
}

export interface ProxyConfig {
  url: string;
  method: string;
  headers?: Record<string, string>;
  params?: Record<string, any>;
  data?: any;
  dbQuery?: string;
  responseSchema?: string | object;
}

export interface ExecutionContext {
  identifier: string;
  logType: 'profile' | 'endpoint' | 'connection';
  profileId?: string;
  endpointId?: string;
  connectionId?: string;
}

export interface MappingConfig {
  fieldMappings?: FieldMapping[];
  strictMode?: boolean;
  responseRootPath?: string;
  myResponseRootPath?: string;
  responseSchema?: string | object;
}

@Injectable()
export class ProxyExecutionEngine {
  private readonly logger = new Logger(ProxyExecutionEngine.name);

  constructor(
    private readonly dbExecutor: DatabaseExecutorService,
    private readonly dbRegistry: ConnectionRegistryService,
    private readonly connectionsService: ConnectionsService,
    private readonly prisma: PrismaService,
  ) { }

  async execute(
    connection: Connection,
    config: ProxyConfig,
    context: ExecutionContext,
    mappingConfig?: MappingConfig,
    skipMapping = false,
  ): Promise<ProxyExecutionResult> {
    const startTime = Date.now();
    let externalData: any;
    let externalStatus = 0;
    let logUrl = '';
    let logMethod = '';
    let mappingError: string | null = null;

    try {
      if (connection.type === ConnectionType.database) {
        ({ externalData, externalStatus, logUrl, logMethod } =
          await this.executeDatabase(connection, config));
      } else {
        ({ externalData, externalStatus, logUrl, logMethod } =
          await this.executeRest(connection, config));
      }

      let mappedData: any = externalData;
      if (!skipMapping) {
        try {
          mappedData = this.applyMapping(externalData, mappingConfig);
        } catch (err: any) {
          mappingError = err.message;
          this.logger.warn(`[Mapping Error] ${err.message}`);
          mappedData = externalData;
        }
      }

      const latencyMs = Date.now() - startTime;
      const success = externalStatus >= 200 && externalStatus < 400;

      await this.saveLog({
        ...context,
        url: logUrl,
        method: logMethod,
        externalStatus,
        latencyMs,
        success,
        ...(!success && { error: `External API returned ${externalStatus}` }),
      });

      return {
        success,
        data: mappedData,
        raw: externalData,
        mapped: mappedData,
        externalStatus,
        latencyMs,
        ...(mappingError && { mappingError }),
      };

    } catch (err: any) {
      const latencyMs = Date.now() - startTime;
      this.logger.error(`[ProxyEngine] Unexpected error: ${err.message}`);

      await this.saveLog({
        ...context,
        url: logUrl,
        method: logMethod,
        externalStatus: 0,
        latencyMs,
        success: false,
        error: err.message,
      });

      return {
        success: false,
        data: null,
        raw: null,
        mapped: null,
        externalStatus: 0,
        latencyMs,
        mappingError: err.message,
      };
    }
  }

  private async executeDatabase(connection: Connection, config: ProxyConfig) {
    if (!config.dbQuery) throw new Error('dbQuery required for database connection');

    const logMethod = 'QUERY';
    const logUrl = `db://${connection.name}`;
    const dbType = this.dbRegistry.getDbType(connection.name);
    const rawQueryMode = dbType === 'mongodb';

    const externalData = await this.dbExecutor.execute(
      connection.name,
      config.dbQuery,
      config.params || {},
      dbType,
      rawQueryMode,
    );

    return { externalData, externalStatus: 200, logUrl, logMethod };
  }

  private async executeRest(connection: Connection, config: ProxyConfig) {
    const logMethod = config.method;
    const logUrl = config.url;

    const resolved = this.connectionsService.buildHeaders(connection, {
      headers: config.headers || {},
      body: config.data,
      queryParams: config.params,
    });

    // this.logger.debug(`[Proxy] CallerType: ${resolved.callerType}`);

    const requestConfig: AxiosRequestConfig = {
      method: config.method,
      url: config.url,
      headers: resolved.headers,
      params: resolved.queryParams ?? config.params,
      data: resolved.body ?? config.data,
      timeout: 15000,
    };
    try {
      const response = await axios.request(requestConfig);
      return {
        externalData: response.data,
        externalStatus: response.status,
        logUrl,
        logMethod,
      };
    } catch (err: any) {
      if (err.response) {
        const { status, data } = err.response;

        // Normalize error body into a consistent shape
        const errorBody = this.normalizeErrorBody(data, status);

        this.logger.warn(
          `[ProxyEngine] External API ${status} @ ${logUrl}: ${errorBody.message}`
        );

        return {
          externalData: errorBody,
          externalStatus: status,
          logUrl,
          logMethod,
        };
      }

      // Network/timeout — no response
      this.logger.error(`[ProxyEngine] Network error @ ${logUrl}: ${err.message}`);
      return {
        externalData: {
          success: false,
          statusCode: 0,
          message: err.code === 'ECONNABORTED'
            ? 'Request timed out'
            : `Network error: ${err.message}`,
        },
        externalStatus: 0,
        logUrl,
        logMethod,
      };
    }
  }

  private normalizeErrorBody(data: any, status: number): {
    success: false;
    statusCode: number;
    message: string;
    errors?: string[];
  } {
    // Already a well-formed error object
    if (data && typeof data === 'object') {
      // Handle array message (e.g. class-validator errors)
      // e.g. { message: ["status must be one of..."] }
      const rawMessage = data.message ?? data.error ?? data.detail ?? data.title ?? null;
      const message = Array.isArray(rawMessage)
        ? rawMessage.join(', ')
        : typeof rawMessage === 'string'
          ? rawMessage
          : `Request failed with status ${status}`;

      return {
        success: false,
        statusCode: data.statusCode ?? status,
        message,
        //Preserve original array as errors[] for frontend use
        ...(Array.isArray(rawMessage) && { errors: rawMessage }),
      };
    }

    // Plain string response
    if (typeof data === 'string' && data.length > 0) {
      return {
        success: false,
        statusCode: status,
        message: data,
      };
    }

    // Fallback
    return {
      success: false,
      statusCode: status,
      message: `Request failed with status ${status}`,
    };
  }

  private applyMapping(externalData: any, mappingConfig?: MappingConfig): any {
    if (!mappingConfig) return externalData;

    const { fieldMappings, strictMode, responseRootPath, myResponseRootPath, responseSchema } = mappingConfig;

    // Profile field mappings take priority
    if (fieldMappings?.length) {
      return MappingEngine.applyProfileTransform(externalData, fieldMappings, {
        strictMode: strictMode ?? false,
        responseRootPath,
        myResponseRootPath,
      });
    }

    // Schema-based mapping fallback
    if (responseSchema) {
      const schema = typeof responseSchema === 'string'
        ? JSON.parse(responseSchema)
        : responseSchema;
      // console.log(externalData, schema);

      const mapped = Array.isArray(externalData)
        ? MappingEngine.schemaTransformArray(externalData, schema)
        : MappingEngine.schemaTransform(externalData, schema);

      // Fallback to raw if schema transform returns empty
      if (Object.keys(mapped || {}).length === 0 && Object.keys(externalData || {}).length > 0) {
        this.logger.warn('[Mapping] Schema transform returned empty → falling back to raw');
        return externalData;
      }

      return mapped;
    }

    return externalData;
  }

  async saveLog(data: Partial<ProxyLog> & { url?: string; method?: string }) {
    await this.prisma.proxyLog.create({
      data: {
        ...(data.profileId && { profileId: data.profileId }),
        ...(data.endpointId && { endpointId: data.endpointId }),
        url: data.url ?? '',
        method: data.method ?? 'GET',
        externalStatus: data.externalStatus ?? 0,
        latencyMs: data.latencyMs ?? 0,
        success: data.success ?? true,
        ...(data.error && { error: data.error }),
      },
    });
  }
}