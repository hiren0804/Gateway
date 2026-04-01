import { Module, forwardRef } from '@nestjs/common';
// Removed non-existent PrismaModule
// Removed non-existent proxy-log.entity (use Prisma ProxyLog)
import { ProxyService } from './proxy.service';
import { ProxyTesterService } from './proxy-tester.service';
import { ProxyExecutionEngine } from './proxy-execution.engine';
import { ProxyController } from './proxy.controller';
import { ProxyAuthMiddleware } from './proxy-auth.middleware';
import { MappingsModule } from '../mappings/mappings.module';
import { ConnectionsModule } from '../connections/connections.module';
import { SourcesModule } from '../sources/sources.module';
import { GatewayModule } from '../gateway/gateway.module';
import { DatabaseModule } from '../database/database.module';
import { CommonModule } from '../../common/common.module';
import { AsyncJobModule } from '../async-job/async-job.module';

@Module({
  imports: [
    CommonModule,
    MappingsModule,
    ConnectionsModule,
    SourcesModule,
    DatabaseModule,
    forwardRef(() => AsyncJobModule),  
    forwardRef(() => GatewayModule),
  ],
  providers: [ProxyService, ProxyTesterService, ProxyExecutionEngine, ProxyAuthMiddleware],
  controllers: [ProxyController],
  exports: [ProxyService, ProxyTesterService],
})
export class ProxyModule {}
