import { Controller, Post, Get, Body, Param, Query, Headers } from '@nestjs/common';
import { ApiTags, ApiOperation } from '@nestjs/swagger';
import { successResponse } from '../../common/response.util';
import type { ApiResponse } from '../../common/response.dto';
import { ProxyService } from './proxy.service';

@ApiTags('proxy')
@Controller('proxy')
export class ProxyController {
  constructor(
    private readonly service: ProxyService,
  ) { }

  @Post('profile/:profileId')
  @ApiOperation({ summary: 'Execute a mapped proxy call via a mapping profile' })
  async executeByProfile(
    @Param('profileId') profileId: string,
    @Body() body: any,
    @Headers() headers: Record<string, string>,
  ): Promise<ApiResponse> {
    const result = await this.service.executeByProfile(profileId, {
      body: body?.body,
      queryParams: body?.queryParams,
      headers,
      pathOverride: body?.pathOverride,
      skipMapping: body?.skipMapping,
      rawResponse: body?.rawResponse,
    });
    return (result);
  }

  @Post('connection/:connectionId')
  @ApiOperation({ summary: 'Forward a raw request to a connection (no mapping)' })
  async executeByConnection(
    @Param('connectionId') connectionId: string,
    @Body() body: any,
    @Headers() headers: Record<string, string>,
  ): Promise<ApiResponse> {
    const result = await this.service.executeByConnection(connectionId, {
      path: body?.path,
      method: body?.method,
      queryParams: body?.queryParams,
      body: body?.body,
      headers,
    });
    return (result);
  }

  @Post('endpoint/:endpointId')
  @ApiOperation({ summary: 'Execute a gateway endpoint via proxy (with logging)' })
  async executeByEndpoint(
    @Param('endpointId') endpointId: string,
    @Body() body: any,
    @Headers() headers: Record<string, string>,
  ): Promise<ApiResponse> {
    const result = await this.service.executeByEndpoint(endpointId, {
      body: body?.body,
      queryParams: body?.queryParams,
      headers,
      pathOverride: body?.pathOverride,
      pathParams: body?.pathParams,
    });
    return result
  }

  @Post('test/:type/:id')
  @ApiOperation({ summary: 'Test proxy execution (profile/endpoint/connection)' })
  async testProxy(
    @Param('type') type: 'profile' | 'endpoint' | 'connection',
    @Param('id') id: string,
    @Body() body: any,
    @Headers() headers: Record<string, string>,
  ): Promise<ApiResponse> {
    const result = await this.service.test(type, id, {
      body: body?.body,
      queryParams: body?.queryParams,
      headers,
      path: body?.path,
      method: body?.method,
      skipMapping: body?.skipMapping,
    });
    return (result);
  }

  @Post('generate-schema')
  @ApiOperation({ summary: 'Generate request/response schema from proxy test' })
  async generateSchema(
    @Body() body: {
      type: 'profile' | 'endpoint' | 'connection';
      id: string;
      method?: string;
      path?: string;
    },
  ): Promise<ApiResponse> {
    const result = await this.service.generateSchema(body.type, body.id, {
      method: body.method,
      path: body.path,
    });
    return successResponse(result);
  }

  @Get('logs')
  @ApiOperation({ summary: 'Get recent proxy execution logs' })
  async getLogs(@Query('profileId') profileId?: string): Promise<ApiResponse> {
    const result = await this.service.getLogs(profileId);
    return successResponse(result);
  }
}