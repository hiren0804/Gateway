import { Controller, Get, Post, Put, Delete, Body, Param, ParseUUIDPipe } from '@nestjs/common';
import { GatewayService } from './gateway.service';
import { MappingsService } from '../mappings/mappings.service';
import { Endpoint, HttpMethod } from '@prisma/client';
import { successResponse } from '../../common/response.util';
import type { ApiResponse } from '../../common/response.dto';

@Controller('gateway/endpoints')
export class EndpointsController {
  constructor(
    private readonly gatewayService: GatewayService,
    private readonly mappingsService: MappingsService,
  ) { }

  @Get()
  async listEndpoints(): Promise<ApiResponse<Endpoint[]>> {
    const result = await this.gatewayService.listEndpoints();
    return successResponse(result);
  }

  @Get('all')
  async listAllEndpoints(): Promise<ApiResponse<Endpoint[]>> {
    const result = await this.gatewayService.listAllEndpoints();
    return successResponse(result);
  }

  @Get(':id')
  async getEndpoint(@Param('id', ParseUUIDPipe) id: string): Promise<ApiResponse<Endpoint>> {
    const result = await this.gatewayService.getEndpoint(id);
    return successResponse(result);
  }

  @Post()
  async createEndpoint(@Body() data: Partial<Endpoint>): Promise<ApiResponse<Endpoint>> {
    data.mode = data.mode || 'sync';
    const result = await this.gatewayService.createEndpoint(data);
    return successResponse(result);
  }

  /**
   * Introspect: works for BOTH REST and DB connections.
   * For DB: pass { connectionId, databaseQuery, queryParams? }
   * For REST: pass { connectionId, externalPath, method, body? }
   */
  @Post('introspect')
  async introspectEndpoint(
    @Body() body: {
      connectionId: string;
      externalPath?: string;
      method?: string;
      body?: string;
      databaseQuery?: string;
      queryParams?: Record<string, any>;
    },
  ): Promise<ApiResponse> {
    const result = await this.gatewayService.introspectEndpoint(
      body.connectionId,
      body.externalPath ?? '',
      body.method ?? 'GET',
      body.body,
      body.databaseQuery,
      body.queryParams,
    );
    return successResponse(result);
  }

  /**
   * Introspect REQUEST schema from sample body (POST/PUT/PATCH only)
   */
  @Post('introspect-request')
  async introspectRequestEndpoint(
    @Body() body: {
      connectionId: string;
      externalPath: string;
      method: string;
      sampleBody?: string;
    },
  ): Promise<ApiResponse> {
    const result = await this.gatewayService.introspectRequestEndpoint(
      body.connectionId,
      body.externalPath,
      body.method as HttpMethod,
      body.sampleBody
    );
    return successResponse(result);
  }

  /**
   * Auto-map: runs DB query / parses REST schema and generates fuzzy field mappings.
   * Optionally accepts { targetFields: string[] } to map to specific field names.
   */
  @Post(':id/auto-map')
  async autoMapEndpoint(
    @Param('id', ParseUUIDPipe) id: string,
    @Body('targetFields') targetFields?: string[],
  ): Promise<ApiResponse> {
    const result = await this.gatewayService.autoMapEndpoint(id, targetFields);
    return successResponse(result);
  }

  @Put(':id')
  async updateEndpoint(@Param('id', ParseUUIDPipe) id: string, @Body() data: Partial<Endpoint>): Promise<ApiResponse<Endpoint>> {
    const result = await this.gatewayService.updateEndpoint(id, data);
    return successResponse(result);
  }

  @Delete(':id')
  async deleteEndpoint(@Param('id', ParseUUIDPipe) id: string): Promise<ApiResponse<void>> {
    await this.gatewayService.deleteEndpoint(id);
    return successResponse(null, 'Endpoint deleted successfully');
  }

  @Post(':id/apply-profile-mappings')
  async applyProfileMappings(
    @Param('id', ParseUUIDPipe) endpointId: string,
    @Body('profileId') profileId: string,
  ): Promise<ApiResponse> {
    const profile = await this.mappingsService.findProfileByIdentifier(profileId);
    const schema = this.mappingsService.convertFieldMappingsToSchema(profile.fieldMappings);
    await this.gatewayService.updateEndpoint(endpointId, { responseSchema: JSON.stringify(schema) });
    return successResponse({ schema }, 'Profile mappings applied successfully');
  }
}

