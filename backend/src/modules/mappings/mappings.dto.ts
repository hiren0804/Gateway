import { IsString, IsOptional, IsEnum, IsBoolean, IsNotEmpty, IsUUID, IsNumber, IsArray, ValidateNested } from 'class-validator';
import { ApiProperty, ApiPropertyOptional, PartialType } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { TransformType } from './field-mapping.entity';

export class CreateFieldMappingDto {
  @ApiProperty() @IsString() @IsNotEmpty() myField: string;
  @ApiPropertyOptional() @IsOptional() @IsString() sourceField?: string;
  @ApiPropertyOptional({ enum: TransformType }) @IsOptional() @IsEnum(TransformType) transform?: TransformType;
  @ApiPropertyOptional() @IsOptional() @IsString() transformConfig?: string;
@ApiPropertyOptional() @IsOptional() @IsBoolean() required?: boolean;
  @ApiPropertyOptional({ description: 'Strip unmapped fields (default true)' }) @IsOptional() @IsBoolean() strictMode?: boolean;
  @ApiPropertyOptional() @IsOptional() @IsString() defaultValue?: string;
  @ApiPropertyOptional() @IsOptional() @IsNumber() order?: number;
}

export class UpdateFieldMappingDto extends PartialType(CreateFieldMappingDto) {}

export class CreateMappingProfileDto {
  @ApiProperty() @IsString() @IsNotEmpty() name: string;
  @ApiPropertyOptional() @IsOptional() @IsString() internalPath?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() description?: string;
  @ApiPropertyOptional() @IsOptional() @IsUUID() mySourceId?: string;
  @ApiPropertyOptional() @IsOptional() @IsUUID() externalSourceId?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() responseRootPath?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() myResponseRootPath?: string;
  @ApiPropertyOptional() @IsOptional() @IsBoolean() isActive?: boolean;
}

export class UpdateMappingProfileDto extends PartialType(CreateMappingProfileDto) {}

export class BulkUpsertFieldMappingsDto {
  @ApiProperty({ type: [CreateFieldMappingDto] })
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => CreateFieldMappingDto)
  mappings: CreateFieldMappingDto[];
}

export class AutoMapDto {
  @ApiPropertyOptional() @IsOptional() @IsString() strategy?: 'exact' | 'fuzzy';
}
