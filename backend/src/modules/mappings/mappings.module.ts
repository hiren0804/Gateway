import { Module } from '@nestjs/common';
// Removed non-existent PrismaModule
import { MappingsService } from './mappings.service';
import { MappingsController } from './mappings.controller';

@Module({
  // imports: [PrismaModule.forFeature()],
  providers: [MappingsService],
  controllers: [MappingsController],
  exports: [MappingsService],
})
export class MappingsModule {}
