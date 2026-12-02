import { db } from '../../db/database';
import { generateUUID } from '../../lib/uuid';
import type { CurrentUser, DailyRateRecord } from '../../types/models';
import type { DailyRateInput, IDailyRateRepo } from '../interfaces';
import { assertPermission, buildCreateMeta, buildUpdateMeta, enqueueSync } from './helpers';

export class DexieDailyRateRepo implements IDailyRateRepo {
  /** Latest non-deleted rate with rate_date <= date (the rate in effect on that date). */
  async getForDate(date: string): Promise<DailyRateRecord | null> {
    const rows = await db.daily_rates
      .where('rate_date')
      .belowOrEqual(date)
      .filter((r) => r.deleted_at === null)
      .toArray();
    if (rows.length === 0) return null;
    rows.sort(
      (a, b) => b.rate_date.localeCompare(a.rate_date) || b.created_at.localeCompare(a.created_at)
    );
    return rows[0];
  }

  /** One row per calendar date: create on first save, update on later saves. */
  async setForDate(input: DailyRateInput, user: CurrentUser): Promise<DailyRateRecord> {
    assertPermission(user, 'settings:manage');

    const existing = await db.daily_rates
      .where('rate_date')
      .equals(input.rate_date)
      .filter((r) => r.deleted_at === null)
      .first();

    const patch = {
      sale_rate_crate: Math.max(0, Math.round(input.sale_rate_crate ?? 0)),
      sale_rate_tray: Math.max(0, Math.round(input.sale_rate_tray)),
      sale_rate_piece: Math.max(0, Math.round(input.sale_rate_piece)),
      purchase_rate_crate: Math.max(0, Math.round(input.purchase_rate_crate ?? 0)),
      purchase_rate_tray: Math.max(0, Math.round(input.purchase_rate_tray)),
      purchase_rate_piece: Math.max(0, Math.round(input.purchase_rate_piece)),
    };

    if (existing) {
      const updated = { ...existing, ...patch, ...buildUpdateMeta() };
      await db.daily_rates.update(existing.id, updated);
      await enqueueSync('daily_rates', existing.id, 'update', updated as unknown as Record<string, unknown>, user);
      return updated;
    }

    const record: DailyRateRecord = {
      id: generateUUID(),
      rate_date: input.rate_date,
      ...patch,
      ...buildCreateMeta(user),
    };
    await db.daily_rates.add(record);
    await enqueueSync('daily_rates', record.id, 'create', record as unknown as Record<string, unknown>, user);
    return record;
  }
}
