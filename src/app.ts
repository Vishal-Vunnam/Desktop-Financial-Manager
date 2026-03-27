import type { Request } from 'express';
import cors from 'cors';
import express from 'express';
import helmet from 'helmet';

import { env } from './config/env';
import { errorHandler } from './middleware/errorHandler';
import { rateLimiters } from './middleware/rateLimit';
import { requestLogger } from './middleware/requestLogger';
import { accountsRouter } from './routes/accounts';
import { alertsRouter } from './routes/alerts';
import { authRouter } from './routes/auth';
import { budgetRouter } from './routes/budget';
import { creditRouter } from './routes/credit';
import { healthRouter } from './routes/health';
import { insightsRouter } from './routes/insights';
import { investmentsRouter } from './routes/investments';
import { netWorthRouter } from './routes/netWorth';
import { plaidRouter } from './routes/plaid';
import { transactionsRouter } from './routes/transactions';

export function createApp() {
  const app = express();

  app.use(
    helmet({
      crossOriginResourcePolicy: false,
    }),
  );

  app.use(
    cors({
      origin(origin, callback) {
        if (!origin) {
          callback(null, true);
          return;
        }

        const isLocalhost = /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin);
        const isPi = origin === env.PI_ORIGIN;

        if (isLocalhost || isPi) {
          callback(null, true);
          return;
        }

        callback(new Error('CORS origin not allowed'));
      },
      credentials: true,
    }),
  );

  app.use(
    express.json({
      verify(req, _res, buf) {
        (req as Request).rawBody = buf.toString('utf8');
      },
    }),
  );

  app.use(requestLogger);
  app.use(rateLimiters.general);

  app.use('/health', healthRouter);
  app.use('/auth', authRouter);
  app.use('/plaid', plaidRouter);
  app.use('/accounts', accountsRouter);
  app.use('/net-worth', netWorthRouter);
  app.use('/transactions', transactionsRouter);
  app.use('/budget', budgetRouter);
  app.use('/investments', investmentsRouter);
  app.use('/credit', creditRouter);
  app.use('/insights', insightsRouter);
  app.use('/alerts', alertsRouter);

  app.use(errorHandler);

  return app;
}
