import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { ConnectionRegistryService } from './connection-registry.service';
import { DatabaseExecutorService } from './database-executor.service';
import { PostgresAdapter } from './adapters/postgres.adapter';
import { QueryParamMapperService } from './query-param-mapper.service';
import { MysqlAdapter } from './adapters/mysql.adapter';
import { MongoAdapter } from './adapters/mongodb.adapter';
import { Connection } from '../connections/connection.entity';


@Module({
    imports: [
        TypeOrmModule.forFeature([Connection]), // No new entities
    ],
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

