import { Controller, Get, Post, Put, Delete, Body, Param, Query } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBody } from '@nestjs/swagger';
import { MappingsService } from './mappings.service';
import {
  CreateMappingProfileDto, UpdateMappingProfileDto,
  CreateFieldMappingDto, BulkUpsertFieldMappingsDto, AutoMapDto,
} from './mappings.dto';
import type { ApiResponse } from '../../common/response.dto';
import { successResponse } from '../../common/response.util';

@ApiTags('mappings')
@Controller('mappings')
export class MappingsController {
  constructor(private readonly service: MappingsService) {}

  // ── Profiles ──────────────────────────────────────────────────────────────

  @Get('profiles')
  @ApiOperation({ summary: 'List all mapping profiles' })
  async findAll(): Promise<ApiResponse<any>> {
    return successResponse(await this.service.findAllProfiles());
  }

  @Get('profiles/:id')
  async findOne(@Param('id') id: string): Promise<ApiResponse<any>> {
    return successResponse(await this.service.findProfileByIdentifier(id));
  }

  @Post('profiles')
  @ApiOperation({ summary: 'Create a mapping profile linking two sources' })
  async create(@Body() dto: CreateMappingProfileDto): Promise<ApiResponse<any>> {
    return successResponse(await this.service.createProfile(dto));
  }

  @Put('profiles/:id')
  async update(@Param('id') id: string, @Body() dto: UpdateMappingProfileDto): Promise<ApiResponse<any>> {
    return successResponse(await this.service.updateProfile(id, dto));
  }

  @Delete('profiles/:id')
  async remove(@Param('id') id: string): Promise<ApiResponse<any>> {
    return successResponse(await this.service.removeProfile(id));
  }

  // ── Field Mappings ────────────────────────────────────────────────────────

  @Post('profiles/:id/field-mappings')
  @ApiOperation({ summary: 'Add a single field mapping to a profile' })
  async addFieldMapping(@Param('id') id: string, @Body() dto: CreateFieldMappingDto): Promise<ApiResponse<any>> {
    return successResponse(await this.service.addFieldMapping(id, dto));
  }

  @Post('profiles/:id/field-mappings/bulk')
  @ApiOperation({ summary: 'Replace all field mappings for a profile (bulk upsert)' })
  async bulkUpsert(@Param('id') id: string, @Body() dto: BulkUpsertFieldMappingsDto): Promise<ApiResponse<any>> {
    return successResponse(await this.service.bulkUpsertFieldMappings(id, dto));
  }

  @Delete('profiles/:id/field-mappings/:fmId')
  async removeFieldMapping(@Param('id') id: string, @Param('fmId') fmId: string): Promise<ApiResponse<any>> {
    return successResponse(await this.service.removeFieldMapping(id, fmId));
  }

  // ── Auto-Map + Preview ────────────────────────────────────────────────────

  @Post('profiles/:id/auto-map')
  @ApiOperation({ summary: 'Auto-suggest field mappings using fuzzy or exact name matching' })
  async autoMap(@Param('id') id: string, @Body() dto: AutoMapDto): Promise<ApiResponse<any>> {
    return successResponse(await this.service.autoMap(id, dto.strategy));
  }

  @Post('profiles/:id/preview')
  @ApiOperation({ summary: 'Preview mapping transformation against sample data' })
  @ApiBody({ schema: { example: { data: { visitor_name: 'John', created_at: '2024-01-01' } } } })
  async preview(@Param('id') id: string, @Body('data') data: any): Promise<ApiResponse<any>> {
    return successResponse(await this.service.previewMapping(id, data));
  }
}
