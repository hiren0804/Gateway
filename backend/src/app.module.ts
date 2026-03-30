import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { TypeOrmModule } from '@nestjs/typeorm';
import { ConnectionsModule } from './modules/connections/connections.module';
import { SourcesModule } from './modules/sources/sources.module';
import { MappingsModule } from './modules/mappings/mappings.module';
import { ProxyModule } from './modules/proxy/proxy.module';
import { Connection } from './modules/connections/connection.entity';
import { Source } from './modules/sources/source.entity';
import { FieldMapping } from './modules/mappings/field-mapping.entity';
import { MappingProfile } from './modules/mappings/mapping-profile.entity';
import { ProxyLog } from './modules/proxy/proxy-log.entity';
import { Endpoint } from './modules/gateway/endpoint.entity';
import { GatewayModule } from './modules/gateway/gateway.module';
import { AsyncJob } from './modules/async-job/async-job.entity';
import { AsyncJobModule } from './modules/async-job/async-job.module';
import { CommonModule } from './common/common.module';

@Module({
  imports: [
    CommonModule,
    ConfigModule.forRoot({ isGlobal: true }),
    TypeOrmModule.forRootAsync({
      imports: [ConfigModule],
      useFactory: (configService: ConfigService) => ({
        type: 'sqlite',
        database: configService.get('DB_PATH', 'api-builder.sqlite'),
        entities: [Connection, Source, FieldMapping, MappingProfile, ProxyLog, Endpoint, AsyncJob],
        synchronize: true,
        logging: false,
      }),
      inject: [ConfigService],
    }),
    ConnectionsModule,
    SourcesModule,
    MappingsModule,
    ProxyModule,
    GatewayModule,
    AsyncJobModule,
  ],
  controllers: [],
})
export class AppModule {}
