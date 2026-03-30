export interface ApiResponse<T = any> {
  success: boolean;
  data: T | null;
  message: string;
}

// Wrap all API responses

