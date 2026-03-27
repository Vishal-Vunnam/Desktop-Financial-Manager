import cron from 'node-cron';

import { prisma } from '../db/prisma';
import { aiInsightService } from '../services/aiInsightService';
import { logger } from '../utils/logger';

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export function startWeeklyInsightsJob() {
  cron.schedule('0 6 * * 0', async () => {
    const users = await prisma.user.findMany({
      select: { id: true },
    });

    let processed = 0;
    let errors = 0;

    for (const user of users) {
      try {
        await aiInsightService.generateWeeklyInsight(user.id);
        processed += 1;
      } catch (error) {
        errors += 1;
        logger.error({ userId: user.id, message: (error as Error).message }, 'Insight generation failed');
      }

      await sleep(1000);
    }

    logger.info({ usersProcessed: processed, errors }, 'Weekly insight generation completed');
  });
}
