import { Controller, Get, Post, Put, Delete, Body, Param, Query } from '@nestjs/common';
import { ApiTags, ApiOperation } from '@nestjs/swagger';
import { SourcesService } from './sources.service';
import { CreateSourceDto, UpdateSourceDto, IntrospectDto } from './source.dto';
import type { ApiResponse } from '../../common/response.dto';
import { successResponse } from '../../common/response.util';

@ApiTags('sources')
@Controller('sources')
export class SourcesController {
  constructor(private readonly service: SourcesService) { }

  @Get()
  @ApiOperation({ summary: 'List sources, optionally filter by connectionId' })
  async findAll(@Query('connectionId') connectionId?: string): Promise<ApiResponse<any>> {
    return successResponse(await this.service.findAll(connectionId));
  }

  @Get(':id')
  async findOne(@Param('id') id: string): Promise<ApiResponse<any>> {
    return successResponse(await this.service.findOne(id));
  }

  @Post()
  @ApiOperation({ summary: 'Register a new source endpoint' })
  async create(@Body() dto: CreateSourceDto): Promise<ApiResponse<any>> {
    return successResponse(await this.service.create(dto));
  }

  @Put(':id')
  async update(@Param('id') id: string, @Body() dto: UpdateSourceDto): Promise<ApiResponse<any>> {
    return successResponse(await this.service.update(id, dto));
  }

  @Delete(':id')
  async remove(@Param('id') id: string): Promise<ApiResponse<any>> {
    return successResponse(await this.service.remove(id));
  }

  @Get('tables/:connectionId')
  @ApiOperation({ summary: 'List tables for DB connection' })
  async getTables(@Param('connectionId') connectionId: string): Promise<ApiResponse<any>> {
    return successResponse(await this.service.getTables(connectionId));
  }

@Post(':id/introspect')
  @ApiOperation({ summary: 'Fire the source and auto-detect its response schema' })
  async introspect(
    @Param('id') id: string,
    @Body() body: IntrospectDto
  ): Promise<ApiResponse<any>> {
    return successResponse(await this.service.introspect(id, body.headers));
  }

  @Post(':id/introspect-request')
  @ApiOperation({ summary: 'Detect request schema from sample request body (POST/PUT/PATCH)' })
  async introspectRequest(
    @Param('id') id: string,
    @Body('sampleRequest') sampleRequest?: string
  ): Promise<ApiResponse<any>> {
    return successResponse(await this.service.introspectRequest(id, sampleRequest));
  }

  @Post(':id/generate-template')
  @ApiOperation({ summary: 'Generate default request body template from requestSchema' })
  async generateTemplate(
    @Param('id') id: string,
    @Body('method') method = 'POST'
  ): Promise<ApiResponse<string>> {
    return successResponse(await this.service.generateTemplate(id, method as any));
  }
}
