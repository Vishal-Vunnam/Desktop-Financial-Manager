import type { Request } from 'express';

import { env } from '../config/env';
import { prisma } from '../db/prisma';
import { AuthError } from './errors';

export async function resolveRequestUserId(req: Request): Promise<string> {
  if (req.auth?.method === 'jwt' && req.auth.userId) {
    return req.auth.userId;
  }

  if (env.PI_USER_ID) {
    return env.PI_USER_ID;
  }

  const users = await prisma.user.findMany({
    select: { id: true },
    take: 2,
    orderBy: { createdAt: 'asc' },
  });

  if (users.length === 1) {
    return users[0].id;
  }

  throw new AuthError(
    'Unable to resolve a user context for API key access',
    'PI_USER_CONTEXT_REQUIRED',
    401,
  );
}
