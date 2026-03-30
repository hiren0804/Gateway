import { ApiResponse } from './response.dto';

export const successResponse = <T = any>(data: T, message: string = 'Operation successful'): ApiResponse<T> => ({
  success: true,
  data,
  message
});

export const errorResponse = (message: string, data: any = null): ApiResponse<any> => ({
  success: false,
  data,
  message
});


