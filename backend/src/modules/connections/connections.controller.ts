import { Controller, Get, Post, Put, Delete, Body, Param, Query } from '@nestjs/common';
import { ApiTags, ApiOperation } from '@nestjs/swagger';
import { ConnectionsService } from './connections.service';
import { CreateConnectionDto, UpdateConnectionDto, TestConnectionDto } from './connection.dto';
import type { ApiResponse } from '../../common/response.dto';
import { successResponse } from '../../common/response.util';

@ApiTags('connections')
@Controller('connections')
export class ConnectionsController {
  constructor(private readonly service: ConnectionsService) {}

  @Get()
  @ApiOperation({ summary: 'List all connections' })
  async findAll(): Promise<ApiResponse<any>> {
    return successResponse(await this.service.findAll());
  }

  @Get(':id')
  @ApiOperation({ summary: 'Get a connection by id' })
  async findOne(@Param('id') id: string): Promise<ApiResponse<any>> {
    return successResponse(await this.service.findOne(id));
  }

  @Post()
  @ApiOperation({ summary: 'Create a new connection' })
  async create(@Body() dto: CreateConnectionDto): Promise<ApiResponse<any>> {
    return successResponse(await this.service.create(dto));
  }

  @Put(':id')
  @ApiOperation({ summary: 'Update a connection' })
  async update(@Param('id') id: string, @Body() dto: UpdateConnectionDto): Promise<ApiResponse<any>> {
    return successResponse(await this.service.update(id, dto));
  }

  @Delete(':id')
  @ApiOperation({ summary: 'Delete a connection' })
  async remove(@Param('id') id: string): Promise<ApiResponse<any>> {
    return successResponse(await this.service.remove(id));
  }

  @Post(':id/test')
  @ApiOperation({ summary: 'Test a connection (fire a GET request)' })
  async test(@Param('id') id: string, @Body() dto: TestConnectionDto): Promise<ApiResponse<any>> {
    return successResponse(await this.service.testConnection(id, dto.endpoint));
  }
}
