import { Module } from '@nestjs/common';
// Removed non-existent PrismaModule
import { ConnectionRegistryService } from './connection-registry.service';
import { DatabaseExecutorService } from './database-executor.service';
import { PostgresAdapter } from './adapters/postgres.adapter';
import { QueryParamMapperService } from './query-param-mapper.service';
import { MysqlAdapter } from './adapters/mysql.adapter';
import { MongoAdapter } from './adapters/mongodb.adapter';

@Module({
    imports: [],
    providers: [
        ConnectionRegistryService,
        DatabaseExecutorService,
        QueryParamMapperService,
        // PostgresAdapter,
        // MysqlAdapter,
        // MongoAdapter,
    ],
    exports: [DatabaseExecutorService, ConnectionRegistryService],
})
export class DatabaseModule { }

