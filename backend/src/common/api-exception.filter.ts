import { ExceptionFilter, Catch, ArgumentsHost, HttpException, HttpStatus } from '@nestjs/common';
import { Request, Response } from 'express';
import { errorResponse } from './response.util';

@Catch()
export class ApiExceptionFilter implements ExceptionFilter {
  catch(exception: unknown, host: ArgumentsHost) {
    const ctx = host.switchToHttp();
    const response = ctx.getResponse<Response>();
    const request = ctx.getRequest<Request>();

    let status = HttpStatus.INTERNAL_SERVER_ERROR;
    let message = 'Internal server error';

    if (exception instanceof HttpException) {
      status = exception.getStatus();
      const errRes = exception.getResponse();
      if (typeof errRes === 'string') {
        message = errRes;
      } else {
        message = (errRes as any).message || errRes['message'] || message;
      }
    } else if (exception instanceof Error) {
      message = exception.message;
    }

    const errorResp = errorResponse(message);

    response.status(status).json(errorResp);
  }
}

