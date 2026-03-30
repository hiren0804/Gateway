import { Controller, Post, Get, Body, Param, Query } from '@nestjs/common';
import { ApiTags, ApiOperation } from '@nestjs/swagger';
import { ProxyTesterService } from './proxy-tester.service';
import { successResponse } from '../../common/response.util';
import type { ApiResponse } from '../../common/response.dto';
import { ProxyService } from './proxy.service';

@ApiTags('proxy')
@Controller('proxy')
export class ProxyController {
  constructor(private readonly service: ProxyService) { }

  @Post('profile/:profileId')
  @ApiOperation({ summary: 'Execute a mapped proxy call via a mapping profile' })
  async executeByProfile(
    @Param('profileId') profileId: string,
    @Body() body: any,
  ): Promise<ApiResponse> {
    const result = await this.service.executeByProfile(profileId, body);
    return successResponse(result);
  }

  @Post('connection/:connectionId')
  @ApiOperation({ summary: 'Forward a raw request to a connection (no mapping)' })
  async executeByConnection(
    @Param('connectionId') connectionId: string,
    @Body() body: any,
  ): Promise<ApiResponse> {
    const result = await this.service.executeByConnection(connectionId, { ...(body as any), path: body.path });
    return successResponse(result);
  }

  @Post('endpoint/:endpointId')
  @ApiOperation({ summary: 'Execute a gateway endpoint via proxy (with logging). Supports ID or name.' })
  async executeByEndpoint(
    @Param('endpointId') endpointId: string,
    @Body() body: any,
  ): Promise<ApiResponse> {
    const result = await this.service.executeByEndpoint(endpointId, body);
    return successResponse(result);
  }

  @Post('test/:type/:id')
  @ApiOperation({ summary: 'Test proxy execution (profile/endpoint/connection) - uniform response structure' })
  async testProxy(
    @Param('type') type: 'profile' | 'endpoint' | 'connection',
    @Param('id') id: string,
    @Body() body: any,
  ): Promise<ApiResponse> {
    const result = await this.service.test(type, id, body);
    return successResponse(result);
  }

  @Get('logs')
  @ApiOperation({ summary: 'Get recent proxy execution logs' })
  async getLogs(@Query('profileId') profileId?: string): Promise<ApiResponse> {
    const result = await this.service.getLogs(profileId);
    return successResponse(result);
  }
}
