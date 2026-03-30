import { Controller, All, Req, Res, Param } from '@nestjs/common';
import { Request, Response } from 'express';
import { GatewayService } from './gateway.service';
import { successResponse, errorResponse } from '../../common/response.util';

@Controller('gateway')
export class GatewayController {
  constructor(private readonly gatewayService: GatewayService) { }

  @All(':integrationName/*')
  async handleGatewayRequest(
    @Param('endpointId') endpointId: string,
    @Req() req: Request,
    @Res() res: Response
  ) {
    try {
      const result = await this.gatewayService.processRequestWithEndpoint(endpointId, req);
      const endpoint = await this.gatewayService.getEndpoint(endpointId);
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
}
