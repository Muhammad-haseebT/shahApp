import { db } from '../../db/database';
import { generateUUID } from '../../lib/uuid';
import type { CurrentUser, DailyRateRecord, RateKind, RateUnit } from '../../types/models';
import type { DailyRateEntryInput, IDailyRateRepo } from '../interfaces';
import { assertPermission, buildCreateMeta, buildUpdateMeta, enqueueSync } from './helpers';

export class DexieDailyRateRepo implements IDailyRateRepo {
  async getRateFor(
    date: string,
    productId: string,
    unit: RateUnit,
    kind: RateKind
  ): Promise<number | null> {
    const rows = await db.daily_rates
      .where('rate_date')
      .belowOrEqual(date)
      .filter(
        (r) =>
          r.deleted_at === null &&
          r.product_id === productId &&
          r.unit === unit &&
          r.kind === kind
      )
      .toArray();
    if (rows.length === 0) return null;
    rows.sort(
      (a, b) => b.rate_date.localeCompare(a.rate_date) || b.created_at.localeCompare(a.created_at)
    );
    return rows[0].rate;
  }

  async getRatesForDate(date: string): Promise<DailyRateRecord[]> {
    const rows = await db.daily_rates
      .where('rate_date')
      .belowOrEqual(date)
      .filter((r) => r.deleted_at === null)
      .toArray();
    rows.sort(
      (a, b) => b.rate_date.localeCompare(a.rate_date) || b.created_at.localeCompare(a.created_at)
    );
    const seen = new Set<string>();
    const result: DailyRateRecord[] = [];
    for (const r of rows) {
      const key = `${r.product_id}:${r.unit}:${r.kind}`;
      if (!seen.has(key)) {
        seen.add(key);
        result.push(r);
      }
    }
    return result;
  }

  async setRatesForDate(
    date: string,
    entries: DailyRateEntryInput[],
    user: CurrentUser
  ): Promise<void> {
    assertPermission(user, 'settings:manage');

    await db.transaction('rw', [db.daily_rates, db.sync_queue], async () => {
      const existingRows = await db.daily_rates
        .where('rate_date')
        .equals(date)
        .filter((r) => r.deleted_at === null)
        .toArray();

      for (const entry of entries) {
        const cleanRate = Math.max(0, Math.round(entry.rate));
        const existing = existingRows.find(
          (r) =>
            r.product_id === entry.product_id &&
            r.unit === entry.unit &&
            r.kind === entry.kind
        );

        if (existing) {
          const updated: DailyRateRecord = {
            ...existing,
            rate: cleanRate,
            ...buildUpdateMeta(),
          };
          await db.daily_rates.update(existing.id, updated);
          await enqueueSync(
            'daily_rates',
            existing.id,
            'update',
            updated as unknown as Record<string, unknown>,
            user
          );
        } else {
          const record: DailyRateRecord = {
            id: generateUUID(),
            rate_date: date,
            product_id: entry.product_id,
            unit: entry.unit,
            kind: entry.kind,
            rate: cleanRate,
            ...buildCreateMeta(user),
          };
          await db.daily_rates.add(record);
          await enqueueSync(
            'daily_rates',
            record.id,
            'create',
            record as unknown as Record<string, unknown>,
            user
          );
        }
      }
    });
  }
}
