import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
// Removed non-existent @nestjs/prisma
import { ConnectionsModule } from './modules/connections/connections.module';
import { SourcesModule } from './modules/sources/sources.module';
import { MappingsModule } from './modules/mappings/mappings.module';
import { ProxyModule } from './modules/proxy/proxy.module';
import { GatewayModule } from './modules/gateway/gateway.module';
import { AsyncJobModule } from './modules/async-job/async-job.module';
import { CommonModule } from './common/common.module';
import { PrismaService } from './prisma/prisma.service';
import { PrismaModule } from './prisma/prisma.module';

@Module({
  imports: [
    CommonModule,
    ConfigModule.forRoot({ isGlobal: true }),
    ConnectionsModule,
    SourcesModule,
    MappingsModule,
    ProxyModule,
    GatewayModule,
    AsyncJobModule,
    PrismaModule
  ],
  providers: [PrismaService],
  controllers: [],
  exports: [PrismaService],
})
export class AppModule {}
