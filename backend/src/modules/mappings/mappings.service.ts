import { Injectable, NotFoundException, BadRequestException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { MappingProfile } from './mapping-profile.entity';
import { FieldMapping, TransformType } from './field-mapping.entity';
import { MappingEngine } from './mapping.engine';
import {
  CreateMappingProfileDto,
  UpdateMappingProfileDto,
  CreateFieldMappingDto,
  BulkUpsertFieldMappingsDto,
} from './mappings.dto';

// Re-exports for proxy services


@Injectable()
export class MappingsService {
  constructor(
    @InjectRepository(MappingProfile) private readonly profileRepo: Repository<MappingProfile>,
    @InjectRepository(FieldMapping) private readonly fmRepo: Repository<FieldMapping>,
  ) { }

  findAllProfiles() {
    return this.profileRepo.find({
      relations: ['mySource', 'externalSource', 'fieldMappings'],
      order: { createdAt: 'DESC' },
    });
  }

  async findProfileByIdentifier(identifier: string) {
    const p = await this.profileRepo.findOne({
      where: [
        { id: identifier },
        { name: identifier },
        { internalPath: identifier }
      ],
      relations: ['mySource', 'externalSource', 'mySource.connection', 'externalSource.connection', 'fieldMappings'],
    });
    if (!p) throw new NotFoundException(`Profile ${identifier} not found`);
    return p;
  }

  createProfile(dto: CreateMappingProfileDto) {
    const p = this.profileRepo.create(dto);
    return this.profileRepo.save(p);
  }

  async updateProfile(id: string, dto: UpdateMappingProfileDto) {
    await this.findProfileByIdentifier(id);
    await this.profileRepo.update(id, dto);
    return this.findProfileByIdentifier(id);
  }

  async removeProfile(id: string) {
    const p = await this.findProfileByIdentifier(id);
    return this.profileRepo.remove(p);
  }

  async addFieldMapping(profileId: string, dto: CreateFieldMappingDto) {
    await this.findProfileByIdentifier(profileId);
    const fm = this.fmRepo.create({ ...dto, profileId });
    return this.fmRepo.save(fm);
  }

  async bulkUpsertFieldMappings(profileId: string, dto: BulkUpsertFieldMappingsDto) {
    await this.findProfileByIdentifier(profileId);
    await this.fmRepo.delete({ profileId });
    const fms = dto.mappings.map((m, i) =>
      this.fmRepo.create({ ...m, profileId, order: m.order ?? i }),
    );
    return this.fmRepo.save(fms);
  }

  async removeFieldMapping(profileId: string, fmId: string) {
    const fm = await this.fmRepo.findOne({ where: { id: fmId, profileId } });
    if (!fm) throw new NotFoundException('Field mapping not found');
    return this.fmRepo.remove(fm);
  }

  async autoMap(profileId: string, strategy: 'exact' | 'fuzzy' = 'fuzzy') {
    const profile = await this.findProfileByIdentifier(profileId);

    const mySchema: Array<{ key: string }> = profile.mySource?.responseSchema
      ? JSON.parse(profile.mySource.responseSchema)
      : [];
    const extSchema: Array<{ key: string }> = profile.externalSource?.responseSchema
      ? JSON.parse(profile.externalSource.responseSchema)
      : [];

    if (!mySchema.length || !extSchema.length) {
      throw new BadRequestException(
        'Both sources must have a detected schema. Run /introspect on each source first.',
      );
    }

    function fuzzyScore(a: string, b: string): number {
      const normalize = (s: string) => s.toLowerCase().replace(/[_\-.\s]/g, '');
      const na = normalize(a);
      const nb = normalize(b);
      if (na === nb) return 1;
      if (na.includes(nb) || nb.includes(na)) return 0.8;
      let common = 0;
      for (let i = 0; i < Math.min(na.length, nb.length); i++) {
        if (na[i] === nb[i]) common++;
        else break;
      }
      return common / Math.max(na.length, nb.length);
    }

    const suggestions: CreateFieldMappingDto[] = [];

    for (const myField of mySchema) {
      let bestMatch: string | null = null;
      let bestScore = 0;

      for (const extField of extSchema) {
        const score = fuzzyScore(myField.key, extField.key);
        if (score > bestScore && score >= (strategy === 'exact' ? 1 : 0.5)) {
          bestScore = score;
          bestMatch = extField.key;
        }
      }

      suggestions.push({
        myField: myField.key,
        sourceField: bestMatch ?? undefined,
        transform: TransformType.RENAME,
        order: suggestions.length,
      });
    }

    return { suggestions, total: suggestions.length, matched: suggestions.filter((s) => s.sourceField).length };
  }

  async previewMapping(profileId: string, sampleData: any) {
    const profile = await this.findProfileByIdentifier(profileId);
    try {
      const result = MappingEngine.applyProfileTransform(sampleData, profile.fieldMappings || []);
      return { success: true, result };
    } catch (err) {
      return { success: false, error: (err as Error).message };
    }
  }

  convertFieldMappingsToSchema(fieldMappings: FieldMapping[]): import('./mapping.engine').SchemaDefinition {
    const properties: Record<string, import('./mapping.engine').SchemaProperty> = {};

    for (const fm of fieldMappings.sort((a, b) => a.order - b.order)) {
      if (!fm.myField || (!fm.sourceField && fm.transform !== TransformType.STATIC)) continue;

      const prop: import('./mapping.engine').SchemaProperty = {
        source: fm.sourceField || '',
      };

      if (fm.transform && fm.transform !== TransformType.DIRECT && fm.transform !== TransformType.RENAME) {
        let config: any = {};
        if (fm.transformConfig) {
          try {
            config = JSON.parse(fm.transformConfig);
          } catch { }
        }

        prop.transform = {
          fn: fm.transform.toString().toUpperCase(),
          config: Object.keys(config).length ? config : undefined,
        };
      }

      properties[fm.myField] = prop;
    }

    return { properties };
  }
}

