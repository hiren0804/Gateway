import { Injectable, Logger } from '@nestjs/common';
import { GatewayException } from '../exceptions/gateway.exception';
import { ErrorCode } from '../exceptions/error-codes.enum';

@Injectable()
export class QueryParamMapperService {
  private readonly logger = new Logger(QueryParamMapperService.name);

  transform(
    query: string,
    params: Record<string, any>,
    dbType: 'postgres' | 'mysql' | 'mongodb' = 'postgres',
    rawMode: boolean = false
  ): { sql: string; values: any[] } {
    if (rawMode) {
      // Raw mode: no transformation/validation, return as-is (for Mongo JSON etc.)
      this.logger.debug(`Raw mode - skipping param mapping`);
      return { sql: query, values: [params] };
    }

    // Convert MySQL backticks to Postgres double-quotes for postgres
    if (dbType === 'postgres') {
      query = query.replace(/`([^`]*)`/g, '"$1"');
    }

    const paramNames = Array.from(query.matchAll(/:(\w+)/g))
      .map(match => match[1]);

    // Only validate if params are actually referenced in query
    const missingParams = paramNames.filter(name => params[name] === undefined);
    if (missingParams.length > 0 && Object.keys(params).length > 0) {
      throw new GatewayException(
        ErrorCode.MISSING_QUERY_PARAM,
        `Missing query parameters: ${missingParams.join(', ')}`
      );
    }

    const values: any[] = [];

    if (dbType === 'postgres') {
      // PostgreSQL uses $1, $2, ... placeholders
      let paramIndex = 1;
      const paramMap: Record<string, number> = {};
      
      const positionalQuery = query.replace(/:(\w+)/g, (_, paramName) => {
        if (!(paramName in paramMap)) {
          paramMap[paramName] = paramIndex++;
          values.push(params[paramName] ?? null);
        }
        return `$${paramMap[paramName]}`;
      });

      this.logger.debug(`Query mapped (pg): ${query} → ${positionalQuery}`);
      return { sql: positionalQuery, values };
    } else {
      // MySQL / others use ? placeholders
      const positionalQuery = query.replace(/:(\w+)/g, (_, paramName) => {
        values.push(params[paramName] ?? null);
        return '?';
      });

      this.logger.debug(`Query mapped (mysql): ${query} → ${positionalQuery}`);
      return { sql: positionalQuery, values };
    }
  }
}
