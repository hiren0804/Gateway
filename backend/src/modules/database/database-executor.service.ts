import { Injectable, Logger } from '@nestjs/common';
import { GatewayException } from '../exceptions/gateway.exception';
import { ErrorCode } from '../exceptions/error-codes.enum';
import { ConnectionRegistryService } from './connection-registry.service';
import { QueryParamMapperService } from './query-param-mapper.service';
import { DbAdapter } from './adapters/db-adapter.interface';

@Injectable()
export class DatabaseExecutorService {
  private readonly logger = new Logger(DatabaseExecutorService.name);

  constructor(
    private readonly registry: ConnectionRegistryService,
    private readonly paramMapper: QueryParamMapperService,
  ) { }

  async execute(
    connectionName: string,
    databaseQuery: any,
    requestParams: Record<string, any>,
    dbType: 'postgres' | 'mysql' | 'mongodb' = 'postgres',
    rawQuery: boolean = false,
  ): Promise<any[]> {

    const adapter = this.registry.resolve(connectionName);

    // 🟢 MongoDB execution
    if (dbType === 'mongodb') {
      this.logger.debug(`Executing Mongo query on [${connectionName}]: ${JSON.stringify(databaseQuery)}`);
      return adapter.execute(databaseQuery);
    }

    // 🟢 SQL databases
    let mappedQuery: string;
    let values: any[];

    if (rawQuery) {
      ({ sql: mappedQuery, values } = this.paramMapper.transform(
        databaseQuery,
        requestParams,
        dbType,
        true,
      ));

      this.logger.debug(`Raw execute on [${connectionName}]: ${mappedQuery}`);

      return adapter.executeRaw(mappedQuery, requestParams);
    }

    ({ sql: mappedQuery, values } = this.paramMapper.transform(
      databaseQuery,
      requestParams,
      dbType,
    ));

    this.logger.debug(
      `Executing on [${connectionName}]: ${mappedQuery} | values: ${JSON.stringify(values)}`,
    );

    return adapter.execute(mappedQuery, values);
  }

  async listTables(connectionName: string): Promise<string[]> {
    const adapter = this.registry.resolve(connectionName);
    return adapter.listTables();
  }
}
