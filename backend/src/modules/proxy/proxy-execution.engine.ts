import { Injectable, } from '@nestjs/common';
import axios, { AxiosRequestConfig } from 'axios';
import { ConnectionRegistryService } from '../database/connection-registry.service';
import { DatabaseExecutorService } from '../database/database-executor.service';
import { ConnectionsService } from '../connections/connections.service';
import { MappingEngine } from '../mappings/mapping.engine';
import type { AuthDecision } from './proxy-auth.middleware';
import { Connection, MappingProfile, ProxyLog } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';

export interface ProxyExecutionResult {
  externalStatus: number;
  latencyMs: number;
  raw: any;
  mapped?: any;
  mappingError?: string;
}

export interface ProxyConfig {
  url: string;
  method: string;
  headers?: Record<string, string>;
  params?: Record<string, any>;
  data?: any;
  dbQuery?: string;
  responseSchema?: string | object;
  responseRootPath?: string;
}

export interface ExecutionContext {
  identifier: string;
  logType: 'profile' | 'endpoint' | 'connection';
  profileId?: string;
  endpointId?: string;
  connectionId?: string;
}

@Injectable()
export class ProxyExecutionEngine {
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
    mappingProfile?: MappingProfile,
    skipMapping = false,
  ): Promise<ProxyExecutionResult> {
    const startTime = Date.now();
    let externalData: any;
    let externalStatus = 0;
    let logUrl = '';
    let logMethod = '';
    let mappingError: string | null = null;

    try {
      if (connection.type === "database") {
        if (!config.dbQuery) {
          throw new Error('dbQuery required for database proxy');
        }
        logMethod = 'QUERY';
        logUrl = `db://${connection.name}`;

        const dbType = this.dbRegistry.getDbType(connection.name);
        const rawQueryMode = dbType === 'mongodb';
        externalData = await this.dbExecutor.execute(
          connection.name,
          config.dbQuery,
          config.params || {},
          dbType,
          rawQueryMode,
        );
        externalStatus = 200;
      } else {
        logMethod = config.method;
        logUrl = config.url;

        const { headers: authHeaders, decisions } = this.connectionsService.buildHeaders(connection, config.headers || {});
        const requestConfig: AxiosRequestConfig = {
          method: config.method,
          url: config.url,
          headers: authHeaders,
          params: config.params,
          data: config.data,
          timeout: 15000,
        };

        const response = await axios.request(requestConfig);
        externalData = response.data;
        externalStatus = response.status;
      }

      // Mapping
      let mappedData: any = externalData;
      if (!skipMapping) {
        if (mappingProfile) {
          try {
            const fieldMappings = await this.prisma.fieldMapping.findMany({
              where: { profileId: mappingProfile.id },
            });
            mappedData = MappingEngine.applyProfileTransform(externalData, fieldMappings || []);
          } catch (err: any) {
            mappingError = err.message;
            mappedData = externalData; // fallback
          }
        } else if (config.responseSchema) {
          const schema = typeof config.responseSchema === 'string'
            ? JSON.parse(config.responseSchema)
            : config.responseSchema;
          mappedData = Array.isArray(externalData)
            ? MappingEngine.schemaTransformArray(externalData, schema)
            : MappingEngine.schemaTransform(externalData, schema);
        }
      }

      // Log success
      await this.saveLog({
        ...context,
        url: logUrl,
        method: logMethod,
        externalStatus,
        latencyMs: Date.now() - startTime,
        success: true,
      });

      return {
        externalStatus,
        latencyMs: Date.now() - startTime,
        raw: externalData,
        mapped: mappedData,
        ...(mappingError && { mappingError }),
      };
    } catch (err: any) {
      externalStatus = err.response?.status ?? 0;

      await this.saveLog({
        ...context,
        url: logUrl,
        method: logMethod,
        externalStatus,
        latencyMs: Date.now() - startTime,
        success: false,
        error: err.message,
      });

      throw err; // rethrow for controller handling
    }
  }

  private async saveLog(data: Partial<ProxyLog>) {
    const validData = {
      ...(data.profileId && { profileId: data.profileId }),
      ...(data.endpointId && { endpointId: data.endpointId }),
      ...(data.url && { url: data.url }),
      ...(data.method && { method: data.method }),
      externalStatus: (data.externalStatus as number) ?? 0,
      latencyMs: (data.latencyMs as number) ?? 0,
      success: (data.success as boolean) ?? true,
      ...(data.error && { error: data.error }),
      ...(data.authDecisions && { authDecisions: data.authDecisions }),
    };
    await this.prisma.proxyLog.create({ data: validData });
  }
}

