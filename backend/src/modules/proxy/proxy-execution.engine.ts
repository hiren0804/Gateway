import { Injectable, } from '@nestjs/common';
import { Repository } from 'typeorm';
import axios, { AxiosRequestConfig } from 'axios';
import { ConnectionRegistryService } from '../database/connection-registry.service';
import { DatabaseExecutorService } from '../database/database-executor.service';
import { ConnectionsService } from '../connections/connections.service';
import { ProxyLog } from './proxy-log.entity';
import { Connection, ConnectionType } from '../connections/connection.entity';
import type { MappingProfile } from '../mappings/mapping-profile.entity';
import { MappingEngine } from '../mappings/mapping.engine';
import { InjectRepository } from '@nestjs/typeorm';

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
    @InjectRepository(ProxyLog)
    private logRepo: Repository<ProxyLog>,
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
      if (connection.type === ConnectionType.DATABASE) {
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

        const headers = this.connectionsService.buildHeaders(connection);
        const requestConfig: AxiosRequestConfig = {
          method: config.method,
          url: config.url,
          headers: { ...headers, ...config.headers },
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
            mappedData = MappingEngine.applyProfileTransform(externalData, mappingProfile.fieldMappings || []);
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
    await this.logRepo.save(this.logRepo.create(data as ProxyLog));
  }
}

