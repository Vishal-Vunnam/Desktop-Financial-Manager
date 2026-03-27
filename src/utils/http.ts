import type { ApiResponse } from '../types/api';

export function successResponse<T>(data: T): ApiResponse<T> {
  return {
    success: true,
    data,
    error: null,
    code: null,
    timestamp: new Date().toISOString(),
  };
}

export function errorResponse(code: string, message: string): ApiResponse<null> {
  return {
    success: false,
    data: null,
    error: message,
    code,
    timestamp: new Date().toISOString(),
  };
}
