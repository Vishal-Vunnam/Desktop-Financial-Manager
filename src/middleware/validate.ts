import type { NextFunction, Request, Response } from 'express';
import type { AnyZodObject, ZodTypeAny } from 'zod';

import { ValidationError } from '../utils/errors';

export function validateRequest(config: {
  body?: ZodTypeAny;
  query?: ZodTypeAny;
  params?: AnyZodObject;
}) {
  return (req: Request, _res: Response, next: NextFunction) => {
    try {
      if (config.body) {
        req.body = config.body.parse(req.body);
      }

      if (config.query) {
        req.query = config.query.parse(req.query);
      }

      if (config.params) {
        req.params = config.params.parse(req.params);
      }

      next();
    } catch (error) {
      next(
        new ValidationError(
          `Request validation failed: ${(error as Error).message}`,
          'VALIDATION_ERROR',
          400,
        ),
      );
    }
  };
}
