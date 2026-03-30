import { BadRequestException } from '@nestjs/common';

export class GatewayException extends BadRequestException {
  constructor(
    public readonly code: string,
    message: string = 'Gateway operation failed',
  ) {
    super({ code, message });
  }
}

