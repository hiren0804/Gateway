import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { MappingProfile } from './mapping-profile.entity';
import { FieldMapping } from './field-mapping.entity';
import { MappingsService } from './mappings.service';
import { MappingsController } from './mappings.controller';

@Module({
  imports: [TypeOrmModule.forFeature([MappingProfile, FieldMapping])],
  providers: [MappingsService],
  controllers: [MappingsController],
  exports: [MappingsService],
})
export class MappingsModule {}
