import { db } from '../../db/database';
import {
  eraseAllLocalData,
  exportDatabaseJSON,
  importDatabaseJSON,
  seedDatabaseIfEmpty,
} from '../../db/seed';
import { clearAppSettingsCache, loadAppSettingsCache } from '../../lib/appSettingsCache';
import { getInvoiceSettings } from '../../lib/invoiceSettings';
import { generateUUID } from '../../lib/uuid';
import type { CurrentUser } from '../../types/models';
import type { InvoiceCounterInfo, ISettingsRepo } from '../interfaces';
import { buildCreateMeta, buildUpdateMeta, enqueueSync } from './helpers';

export class DexieSettingsRepo implements ISettingsRepo {
  async initializeWorkspace(): Promise<void> {
    await seedDatabaseIfEmpty();
    await loadAppSettingsCache();
  }

  async exportJSON(): Promise<string> {
    return exportDatabaseJSON();
  }

  async importJSON(rawJson: string): Promise<void> {
    await importDatabaseJSON(rawJson);
    await loadAppSettingsCache();
  }

  async eraseAllLocalData(): Promise<void> {
    clearAppSettingsCache();
    await eraseAllLocalData();
    await loadAppSettingsCache();
  }

  async getInvoiceCounterInfo(): Promise<InvoiceCounterInfo> {
    const inv = getInvoiceSettings();
    const [saleCounter, purchaseCounter, estimateCounter, salesCount] =
      await db.transaction('r', [db.counters, db.sales], async () =>
        Promise.all([
          db.counters.where('key').equals('sale').first(),
          db.counters.where('key').equals('purchase').first(),
          db.counters.where('key').equals('estimate').first(),
          db.sales.filter((s) => s.deleted_at === null).count(),
        ])
      );
    return {
      sale_prefix: saleCounter?.prefix ?? inv.sale_prefix,
      sale_next_seq: saleCounter?.next_seq ?? 1,
      purchase_prefix: purchaseCounter?.prefix ?? inv.purchase_prefix,
      estimate_prefix: estimateCounter?.prefix ?? inv.estimate_prefix,
      has_sales: salesCount > 0,
    };
  }

  async updateInvoiceCounterInfo(
    input: { sale_prefix: string; sale_next_seq: number; purchase_prefix: string; estimate_prefix?: string },
    user: CurrentUser
  ): Promise<void> {
    const cleanNext = Math.max(1, Math.round(input.sale_next_seq));
    const cleanSalePrefix = input.sale_prefix.trim() || 'INV-';
    const cleanPurchasePrefix = input.purchase_prefix.trim() || 'PU-';
    const cleanEstimatePrefix = input.estimate_prefix?.trim() || 'EST-';

    await db.transaction('rw', [db.counters, db.sales, db.sync_queue], async () => {
      const salesCount = await db.sales.filter((s) => s.deleted_at === null).count();
      const saleCounter = await db.counters.where('key').equals('sale').first();
      if (salesCount > 0 && saleCounter && cleanNext < saleCounter.next_seq) {
        throw new Error(
          `Next invoice number can only be increased (>= ${saleCounter.next_seq}) once invoices exist.`
        );
      }

      if (saleCounter) {
        const patch = {
          prefix: cleanSalePrefix,
          next_seq: cleanNext,
          ...buildUpdateMeta(),
        };
        await db.counters.update(saleCounter.id, patch);
        await enqueueSync('counters', saleCounter.id, 'update', { ...saleCounter, ...patch }, user);
      } else {
        const rec = {
          id: generateUUID(),
          key: 'sale' as const,
          prefix: cleanSalePrefix,
          next_seq: cleanNext,
          ...buildCreateMeta(user),
        };
        await db.counters.add(rec);
        await enqueueSync('counters', rec.id, 'create', rec as unknown as Record<string, unknown>, user);
      }

      const purchaseCounter = await db.counters.where('key').equals('purchase').first();
      if (purchaseCounter) {
        const patch = { prefix: cleanPurchasePrefix, ...buildUpdateMeta() };
        await db.counters.update(purchaseCounter.id, patch);
        await enqueueSync('counters', purchaseCounter.id, 'update', { ...purchaseCounter, ...patch }, user);
      } else {
        const rec = {
          id: generateUUID(),
          key: 'purchase' as const,
          prefix: cleanPurchasePrefix,
          next_seq: 1,
          ...buildCreateMeta(user),
        };
        await db.counters.add(rec);
        await enqueueSync('counters', rec.id, 'create', rec as unknown as Record<string, unknown>, user);
      }

      const estimateCounter = await db.counters.where('key').equals('estimate').first();
      if (estimateCounter) {
        const patch = { prefix: cleanEstimatePrefix, ...buildUpdateMeta() };
        await db.counters.update(estimateCounter.id, patch);
        await enqueueSync('counters', estimateCounter.id, 'update', { ...estimateCounter, ...patch }, user);
      } else {
        const rec = {
          id: generateUUID(),
          key: 'estimate' as const,
          prefix: cleanEstimatePrefix,
          next_seq: 1,
          ...buildCreateMeta(user),
        };
        await db.counters.add(rec);
        await enqueueSync('counters', rec.id, 'create', rec as unknown as Record<string, unknown>, user);
      }
    });
  }
}
