import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { DatabaseModule } from '../database/database.module';
import { GatewayController } from './gateway.controller';
import { EndpointsController } from './endpoints.controller';
import { GatewayService } from './gateway.service';
import { Endpoint } from './endpoint.entity';
import { ConnectionsModule } from '../connections/connections.module';
import { MappingsModule } from '../mappings/mappings.module';
import { Connection } from '../connections/connection.entity';
import { AsyncJobModule } from '../async-job/async-job.module';
import { CommonModule } from '../../common/common.module';

@Module({
  imports: [
    CommonModule,
    TypeOrmModule.forFeature([Endpoint, Connection]),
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
