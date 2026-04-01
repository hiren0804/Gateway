import { Module } from '@nestjs/common';
// Removed non-existent PrismaModule
import { DatabaseModule } from '../database/database.module';
import { GatewayController } from './gateway.controller';
import { EndpointsController } from './endpoints.controller';
import { GatewayService } from './gateway.service';
import { ConnectionsModule } from '../connections/connections.module';
import { MappingsModule } from '../mappings/mappings.module';
import { AsyncJobModule } from '../async-job/async-job.module';
import { CommonModule } from '../../common/common.module';

@Module({
  imports: [
    CommonModule,
    // PrismaModule.forFeature(),
    DatabaseModule,
    ConnectionsModule,
    MappingsModule,
    AsyncJobModule,
  ],
  controllers: [EndpointsController, GatewayController],
  providers: [GatewayService],
  exports: [GatewayService],
})
export class GatewayModule {}
