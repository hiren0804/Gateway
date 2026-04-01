import { Module } from '@nestjs/common';
// Removed non-existent PrismaModule
import { DatabaseModule } from '../database/database.module';
import { ConnectionsService } from './connections.service';
import { ConnectionsController } from './connections.controller';
import { ConnectionRegistryService } from '../database/connection-registry.service';
import { ProxyAuthMiddleware } from './proxy/proxy-auth.middleware';

@Module({
  imports: [DatabaseModule],
providers: [ConnectionsService, ConnectionRegistryService, ProxyAuthMiddleware],
    ConnectionRegistryService,
    ProxyAuthMiddleware
  ],
  controllers: [ConnectionsController],
  exports: [ConnectionsService],
})
export class ConnectionsModule { }
