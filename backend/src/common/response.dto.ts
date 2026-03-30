import { ApiProperty } from '@nestjs/swagger';

export interface ApiResponse<T = any> {
  success: boolean;
  data: T | null;
  message: string;
}

export type SuccessResponse<T> = ApiResponse<T>;
export type ErrorResponse = ApiResponse<null>;

