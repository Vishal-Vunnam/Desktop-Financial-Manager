import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { z } from 'zod';

import { prisma } from '../db/prisma';
import { requireAuth } from '../middleware/auth';
import { rateLimiters } from '../middleware/rateLimit';
import { validateRequest } from '../middleware/validate';
import { AuthError, NotFoundError, ValidationError } from '../utils/errors';
import { successResponse } from '../utils/http';
import { generateUserToken } from '../middleware/auth';

const loginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(8),
});

const registerSchema = z.object({
  email: z.string().email(),
  password: z.string().min(12).max(128),
});

export const authRouter = Router();

authRouter.post(
  '/register',
  rateLimiters.auth,
  validateRequest({ body: registerSchema }),
  async (req, res, next) => {
    try {
      const { email, password } = req.body as z.infer<typeof registerSchema>;
      const existing = await prisma.user.findUnique({ where: { email } });

      if (existing) {
        throw new ValidationError('Email is already registered', 'EMAIL_ALREADY_REGISTERED', 409);
      }

      const passwordHash = await bcrypt.hash(password, 12);
      const user = await prisma.user.create({
        data: {
          email,
          passwordHash,
        },
      });

      res.status(201).json(
        successResponse({
          token: generateUserToken(user.id),
          user: {
            id: user.id,
            email: user.email,
          },
        }),
      );
    } catch (error) {
      next(error);
    }
  },
);

authRouter.post(
  '/login',
  rateLimiters.auth,
  validateRequest({ body: loginSchema }),
  async (req, res, next) => {
    try {
      const { email, password } = req.body as z.infer<typeof loginSchema>;
      const user = await prisma.user.findUnique({ where: { email } });

      if (!user) {
        throw new NotFoundError('User not found', 'USER_NOT_FOUND', 404);
      }

      const passwordMatches = await bcrypt.compare(password, user.passwordHash);
      if (!passwordMatches) {
        throw new AuthError('Invalid credentials', 'INVALID_CREDENTIALS', 401);
      }

      res.json(
        successResponse({
          token: generateUserToken(user.id),
          user: {
            id: user.id,
            email: user.email,
          },
        }),
      );
    } catch (error) {
      next(error);
    }
  },
);

authRouter.post('/refresh', requireAuth, (req, res, next) => {
  try {
    if (!req.auth?.userId) {
      throw new AuthError('JWT authentication required', 'JWT_REQUIRED', 401);
    }

    res.json(
      successResponse({
        token: generateUserToken(req.auth.userId),
      }),
    );
  } catch (error) {
    next(error);
  }
});

authRouter.get('/me', requireAuth, async (req, res, next) => {
  try {
    if (!req.auth?.userId) {
      throw new AuthError('JWT authentication required', 'JWT_REQUIRED', 401);
    }

    const user = await prisma.user.findUnique({
      where: { id: req.auth.userId },
      select: {
        id: true,
        email: true,
        createdAt: true,
      },
    });

    if (!user) {
      throw new NotFoundError('User not found', 'USER_NOT_FOUND', 404);
    }

    res.json(successResponse(user));
  } catch (error) {
    next(error);
  }
});
