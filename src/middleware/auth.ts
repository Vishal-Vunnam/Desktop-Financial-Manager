import crypto from 'crypto';

import type { NextFunction, Request, Response } from 'express';
import jwt from 'jsonwebtoken';

import { env } from '../config/env';
import { AuthError } from '../utils/errors';
import { errorResponse } from '../utils/http';
import { logger } from '../utils/logger';

function safeApiKeyEquals(provided: string, expected: string) {
  const providedBuffer = Buffer.from(provided, 'utf8');
  const expectedBuffer = Buffer.from(expected, 'utf8');

  if (providedBuffer.length !== expectedBuffer.length) {
    return false;
  }

  return crypto.timingSafeEqual(providedBuffer, expectedBuffer);
}

export function verifyUserToken(token: string) {
  const payload = jwt.verify(token, env.JWT_SECRET, {
    algorithms: ['HS256'],
  }) as jwt.JwtPayload;

  if (typeof payload.sub !== 'string') {
    throw new AuthError('Invalid token payload', 'INVALID_TOKEN', 401);
  }

  return {
    userId: payload.sub,
    payload,
  };
}

export function requireAuth(req: Request, _res: Response, next: NextFunction) {
  const authorization = req.header('authorization');

  if (!authorization) {
    logger.warn({ ip: req.ip }, 'authentication failed: missing authorization header');
    next(new AuthError('Authentication required', 'AUTH_REQUIRED', 401));
    return;
  }

  const [scheme, token] = authorization.split(' ');

  try {
    if (scheme === 'Bearer' && token) {
      const verified = verifyUserToken(token);

      req.auth = {
        method: 'jwt',
        userId: verified.userId,
        role: 'user',
      };

      next();
      return;
    }

    if (scheme === 'ApiKey' && token && safeApiKeyEquals(token, env.PI_DEVICE_API_KEY)) {
      req.auth = {
        method: 'apiKey',
        role: 'pi_device',
      };

      next();
      return;
    }

    logger.warn({ ip: req.ip }, 'authentication failed: invalid credentials');
    next(new AuthError('Invalid credentials', 'INVALID_CREDENTIALS', 401));
  } catch (error) {
    logger.warn({ ip: req.ip }, 'authentication failed: token verification failed');
    next(
      error instanceof AuthError
        ? error
        : new AuthError('Invalid or expired token', 'INVALID_TOKEN', 401),
    );
  }
}

export function requireWriteAccess(req: Request, res: Response, next: NextFunction) {
  if (req.auth?.method === 'apiKey') {
    res.status(403).json(errorResponse('READ_ONLY_API_KEY', 'API key access is read-only'));
    return;
  }

  next();
}

export function generateUserToken(userId: string) {
  return jwt.sign({}, env.JWT_SECRET, {
    algorithm: 'HS256',
    expiresIn: '24h',
    subject: userId,
  });
}

export { safeApiKeyEquals };
