import { IsString, IsOptional, IsEnum, IsBoolean, IsNotEmpty, IsUUID } from 'class-validator';
import { ApiProperty, ApiPropertyOptional, PartialType } from '@nestjs/swagger';
import { HttpMethod } from '@prisma/client';

export class CreateSourceDto {
  @ApiProperty() @IsString() @IsNotEmpty() name: string;
  @ApiPropertyOptional() @IsOptional() @IsString() description?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() path?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() dbQuery?: string;
  @ApiPropertyOptional({ enum: HttpMethod }) @IsOptional() @IsEnum(HttpMethod) method?: HttpMethod;
  @ApiPropertyOptional() @IsOptional() @IsString() dbDriver?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() headers?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() queryParams?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() bodyTemplate?: string;
@ApiPropertyOptional() @IsOptional() @IsString() responseSchema?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() requestSchema?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() sampleRequest?: string;
  @ApiPropertyOptional() @IsOptional() @IsBoolean() isMiddleware?: boolean;
  @ApiProperty() @IsUUID() connectionId: string;
}

export class UpdateSourceDto extends PartialType(CreateSourceDto) {}

export class IntrospectDto {
  @ApiPropertyOptional({ description: 'JSON string of auth headers e.g. {"X-API-Key": "sk-123"}' })
  @IsOptional()
  @IsString()
  headers?: string;
}
