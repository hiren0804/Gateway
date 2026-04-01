import { Module } from '@nestjs/common';
// Removed non-existent PrismaModule
import { SourcesService } from './sources.service';
import { SourcesController } from './sources.controller';
import { ConnectionsModule } from '../connections/connections.module';
import { DatabaseModule } from '../database/database.module';

@Module({
  imports: [ConnectionsModule, DatabaseModule],
  providers: [SourcesService],
  controllers: [SourcesController],
  exports: [SourcesService],
})
export class SourcesModule {}
