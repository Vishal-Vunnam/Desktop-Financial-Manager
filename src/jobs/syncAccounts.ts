import cron from 'node-cron';
import { ItemStatus } from '@prisma/client';

import { prisma } from '../db/prisma';
import { plaidService } from '../services/plaidService';
import { formatISODate } from '../services/serviceUtils';
import { logger } from '../utils/logger';

export function startNightlySyncJob() {
  cron.schedule('0 2 * * *', async () => {
    const items = await prisma.plaidItem.findMany({
      where: {
        status: ItemStatus.ACTIVE,
      },
      select: {
        id: true,
        institutionName: true,
      },
    });

    let synced = 0;
    let errors = 0;

    for (const item of items) {
      const endDate = new Date();
      const startDate = new Date();
      startDate.setDate(startDate.getDate() - 30);

      try {
        await plaidService.syncAccounts(item.id);
        await plaidService.syncTransactions(item.id, formatISODate(startDate), formatISODate(endDate));
        synced += 1;
      } catch (error) {
        errors += 1;
        logger.error(
          {
            plaidItemId: item.id,
            institutionName: item.institutionName,
            message: (error as Error).message,
          },
          'Nightly Plaid sync failed',
        );
      }
    }

    logger.info({ itemsSynced: synced, errors }, 'Nightly account sync completed');
  });
}
