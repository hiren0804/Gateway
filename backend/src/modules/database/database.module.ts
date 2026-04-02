import { Module } from '@nestjs/common';
import { ConnectionRegistryService } from './connection-registry.service';
import { DatabaseExecutorService } from './database-executor.service';
import { QueryParamMapperService } from './query-param-mapper.service';

@Module({
    imports: [],
    providers: [
        ConnectionRegistryService,
        DatabaseExecutorService,
        QueryParamMapperService,

    ],
    exports: [DatabaseExecutorService, ConnectionRegistryService],
})
export class DatabaseModule { }

