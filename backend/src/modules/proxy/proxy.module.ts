import { Module, forwardRef } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { ProxyLog } from './proxy-log.entity';
import { ProxyService } from './proxy.service';
import { ProxyTesterService } from './proxy-tester.service';
import { ProxyExecutionEngine } from './proxy-execution.engine';
import { ProxyController } from './proxy.controller';
import { MappingsModule } from '../mappings/mappings.module';
import { ConnectionsModule } from '../connections/connections.module';
import { SourcesModule } from '../sources/sources.module';
import { Endpoint } from '../gateway/endpoint.entity';
import { Connection } from '../connections/connection.entity';
import { GatewayModule } from '../gateway/gateway.module';
import { DatabaseModule } from '../database/database.module';
import { CommonModule } from '../../common/common.module';
import { AsyncJobModule } from '../async-job/async-job.module';

@Module({
  imports: [
    CommonModule,
    TypeOrmModule.forFeature([Endpoint, Connection, ProxyLog]),
    MappingsModule,
    ConnectionsModule,
    SourcesModule,
    DatabaseModule,
    forwardRef(() => AsyncJobModule),  
    forwardRef(() => GatewayModule),
  ],
  providers: [ProxyService, ProxyTesterService, ProxyExecutionEngine],
  controllers: [ProxyController],
  exports: [ProxyService, ProxyTesterService],
})
export class ProxyModule { }