import { IsString, IsOptional, IsEnum, IsBoolean, IsNotEmpty } from 'class-validator';
import { ApiProperty, ApiPropertyOptional, PartialType } from '@nestjs/swagger';
import { ConnectionType, AuthType } from '@prisma/client';

export class CreateConnectionDto {
  @ApiProperty() @IsString() @IsNotEmpty() name: string;
  @ApiPropertyOptional() @IsOptional() @IsString() description?: string;
  @ApiPropertyOptional({ enum: ConnectionType }) @IsOptional() @IsEnum(ConnectionType) type?: ConnectionType;
  @ApiPropertyOptional() @IsOptional() @IsString() baseUrl?: string;
@ApiPropertyOptional({ enum: AuthType }) @IsOptional() @IsEnum(AuthType) authType?: AuthType;
  @ApiPropertyOptional() @IsOptional() @IsEnum(['manual', 'client', 'manual_first', 'client_first']) authPriority?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() authConfig?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() defaultHeaders?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() dbDriver?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() dbConnectionString?: string;
  @ApiPropertyOptional() @IsOptional() @IsBoolean() isActive?: boolean;
  @ApiPropertyOptional() @IsOptional() @IsString() color?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() icon?: string;
}

export class UpdateConnectionDto extends PartialType(CreateConnectionDto) {}

export class TestConnectionDto {
  @ApiPropertyOptional() @IsOptional() @IsString() endpoint?: string;
}
