import type { NextFunction, Request, Response } from 'express';

import { logger } from '../utils/logger';

export function requestLogger(req: Request, res: Response, next: NextFunction) {
  const start = process.hrtime.bigint();

  res.on('finish', () => {
    const durationMs = Number(process.hrtime.bigint() - start) / 1_000_000;

    logger.info(
      {
        method: req.method,
        path: req.originalUrl,
        statusCode: res.statusCode,
        latencyMs: Number(durationMs.toFixed(2)),
        ip: req.ip,
        userId: req.auth?.userId,
      },
      'request completed',
    );
  });

  next();
}
