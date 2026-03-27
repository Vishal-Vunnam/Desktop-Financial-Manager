import type { NextFunction, Request, Response } from 'express';

import { env } from '../config/env';
import { errorResponse } from '../utils/http';
import { isAppError } from '../utils/errors';
import { logger } from '../utils/logger';

export function errorHandler(
  error: unknown,
  req: Request,
  res: Response,
  _next: NextFunction,
) {
  if (isAppError(error)) {
    if (error.statusCode >= 500) {
      logger.error(
        {
          userId: req.auth?.userId,
          route: req.originalUrl,
          method: req.method,
          errorCode: error.code,
          message: error.message,
        },
        'operational application error',
      );
    }

    res.status(error.statusCode).json(errorResponse(error.code, error.message));
    return;
  }

  const unknownError = error as Error;

  logger.error(
    {
      userId: req.auth?.userId,
      route: req.originalUrl,
      method: req.method,
      message: unknownError.message,
      stack: env.NODE_ENV === 'production' ? undefined : unknownError.stack,
    },
    'unhandled error',
  );

  res.status(500).json(errorResponse('INTERNAL_SERVER_ERROR', 'Internal server error'));
}
