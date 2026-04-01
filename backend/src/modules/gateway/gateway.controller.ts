import { Controller, All, Req, Res, Param } from '@nestjs/common';
import { Request, Response } from 'express';
import { GatewayService } from './gateway.service';
import { successResponse, errorResponse } from '../../common/response.util';

@Controller('gateway')
export class GatewayController {
  constructor(private readonly gatewayService: GatewayService) { }

  @All(':integrationName/*')
  async handleGatewayRequest(
    @Param('integrationName') integrationName: string,
    @Req() req: Request,
    @Res() res: Response
  ) {
    try {
      // Extract full gateway path: everything after /gateway/integrationName
      const fullGatewayPath = this.extractFullGatewayPath(req.path, integrationName);
      const gatewayInfo = {
        fullGatewayPath,
        method: req.method as string,
        integrationName
      };
      
      const result = await this.gatewayService.processRequestWithEndpoint(gatewayInfo, req);
      const endpoint = await this.gatewayService.getEndpoint(integrationName);
      
      // Skip envelope if endpoint.noEnvelope=true (for clean API responses)
      if (endpoint?.noEnvelope) {
        return res.json(successResponse(result));
      }
      return res.json(successResponse(result));
    } catch (err: any) {
      let status = 500;
      let message = err.message || 'Internal server error';

      if (err.status) {
        status = err.status;
        message = err.message || err.data?.message || message;
      } else {
        status = err.message === 'Endpoint not found' || err.message === 'Integration not found' ? 404 : 500;
      }

      const errorResp = errorResponse(message);
      return res.status(status).json(errorResp);
    }
  }

  private extractFullGatewayPath(fullPath: string, integrationName: string): string {
    // Remove /gateway/integrationName prefix, keep everything after
    const prefixRegex = new RegExp(`^\\/gateway\\/${integrationName}\\/*`);
    const cleanPath = fullPath.replace(prefixRegex, '').replace(/^\//, '');
    
    // If empty after prefix, use root path
    return cleanPath || '/';
  }
}
