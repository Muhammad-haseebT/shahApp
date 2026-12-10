import { db } from '../../db/database';
import { DEFAULT_BUSINESS_ID, DEFAULT_USER_ID } from '../../lib/constants';
import {
  planInitialPaidMigration,
  type MigrationBillUpdate,
  type MigrationOrphanItem,
  type MigrationPartyReport,
  type MigrationPlanOutput,
  type MigrationSkippedItem,
} from '../../lib/money/initialPaidMigration';
import type { CurrentUser } from '../../types/models';
import { enqueueSync } from './helpers';
import { refreshPartyCache } from './partyCache';

export const MIGRATION_REPORT_STORAGE_KEY = 'migration_initial_paid_v1_report';

export interface MigrationResult {
  parties: MigrationPartyReport[];
  orphans: MigrationOrphanItem[];
  skipped: MigrationSkippedItem[];
  summary: {
    totalParties: number;
    migrated: number;
    already_migrated: number;
    needs_review: number;
    appliedUpdates: number;
    orphans: number;
    skipped: number;
  };
  walkInUpdates: number;
}

function migrationUserFor(businessId?: string, userId?: string): CurrentUser {
  return {
    id: userId || DEFAULT_USER_ID,
    name: 'Migration',
    role: 'owner',
    business_id: businessId || DEFAULT_BUSINESS_ID,
    business_name: '',
  };
}

export async function countBillsMissingInitialPaid(): Promise<{ sales: number; purchases: number }> {
  const [salesAll, purchasesAll] = await Promise.all([
    db.sales.toArray(),
    db.purchases.toArray(),
  ]);
  return {
    sales: salesAll.filter(
      (s) => s.deleted_at === null && (s.initial_paid === undefined || s.initial_paid === null)
    ).length,
    purchases: purchasesAll.filter(
      (p) => p.deleted_at === null && (p.initial_paid === undefined || p.initial_paid === null)
    ).length,
  };
}

export async function runInitialPaidMigration(): Promise<MigrationResult> {
  const [customers, suppliers, sales, purchases, payments] = await Promise.all([
    db.customers.toArray(),
    db.suppliers.toArray(),
    db.sales.toArray(),
    db.purchases.toArray(),
    db.payments.toArray(),
  ]);

  const plan: MigrationPlanOutput = planInitialPaidMigration({
    customers: customers.map((c) => ({ id: c.id, opening_balance: c.opening_balance })),
    suppliers: suppliers.map((s) => ({ id: s.id, opening_balance: s.opening_balance })),
    sales: sales.map((s) => ({
      id: s.id,
      customer_id: s.customer_id ?? null,
      bill_no: s.bill_no,
      bill_date: s.bill_date,
      created_at: s.created_at,
      total_amount: s.total_amount,
      paid_amount: s.paid_amount,
      initial_paid: s.initial_paid,
      deleted_at: s.deleted_at,
    })),
    purchases: purchases.map((p) => ({
      id: p.id,
      supplier_id: p.supplier_id ?? null,
      bill_no: p.bill_no,
      bill_date: p.bill_date,
      created_at: p.created_at,
      total_amount: p.total_amount,
      paid_amount: p.paid_amount,
      initial_paid: p.initial_paid,
      deleted_at: p.deleted_at,
    })),
    payments: payments.map((pm) => ({
      id: pm.id,
      party_type: pm.party_type,
      party_id: pm.party_id,
      payment_date: pm.payment_date,
      created_at: pm.created_at,
      amount: pm.amount,
      deleted_at: pm.deleted_at,
    })),
  });

  const salePartyById = new Map(sales.map((s) => [s.id, s.customer_id ?? null]));
  const purchasePartyById = new Map(purchases.map((p) => [p.id, p.supplier_id ?? null]));

  const updatesByParty = new Map<string, MigrationBillUpdate[]>();
  const walkInUpdatesList: MigrationBillUpdate[] = [];

  for (const u of plan.updates) {
    const partyId =
      u.table === 'sales' ? salePartyById.get(u.id) ?? null : purchasePartyById.get(u.id) ?? null;
    if (partyId === null) {
      walkInUpdatesList.push(u);
    } else {
      const partyType = u.table === 'sales' ? 'customer' : 'supplier';
      const key = `${partyType}:${partyId}`;
      const list = updatesByParty.get(key);
      if (list) list.push(u);
      else updatesByParty.set(key, [u]);
    }
  }

  let appliedUpdates = 0;
  const finalParties: MigrationPartyReport[] = [];

  for (const party of plan.parties) {
    if (party.status !== 'migrated') {
      finalParties.push(party);
      continue;
    }

    const partyUpdates = updatesByParty.get(`${party.type}:${party.id}`) ?? [];
    try {
      await db.transaction(
        'rw',
        [db.sales, db.purchases, db.sync_queue, db.customers, db.suppliers, db.payments, db.app_settings],
        async () => {
          const now = new Date().toISOString();
          for (const u of partyUpdates) {
            if (u.table === 'sales') {
              const row = await db.sales.get(u.id);
              if (!row) continue;
              const updated = {
                ...row,
                initial_paid: u.initial_paid,
                updated_at: now,
                sync_status: 'pending' as const,
              };
              await db.sales.put(updated);
              await enqueueSync(
                'sales',
                row.id,
                'update',
                updated as unknown as Record<string, unknown>,
                migrationUserFor(row.business_id, row.created_by),
              );
            } else {
              const row = await db.purchases.get(u.id);
              if (!row) continue;
              const updated = {
                ...row,
                initial_paid: u.initial_paid,
                updated_at: now,
                sync_status: 'pending' as const,
              };
              await db.purchases.put(updated);
              await enqueueSync(
                'purchases',
                row.id,
                'update',
                updated as unknown as Record<string, unknown>,
                migrationUserFor(row.business_id, row.created_by),
              );
            }
          }
          await refreshPartyCache(party.type, party.id);
        },
      );
      appliedUpdates += partyUpdates.length;
      finalParties.push(party);
    } catch {
      finalParties.push({
        ...party,
        status: 'needs_review',
        reasons: [...party.reasons, 'transaction_failed'],
        billsChanged: [],
      });
    }
  }

  let walkInApplied = 0;
  if (walkInUpdatesList.length > 0) {
    await db.transaction('rw', [db.sales, db.purchases, db.sync_queue], async () => {
      const now = new Date().toISOString();
      for (const u of walkInUpdatesList) {
        if (u.table === 'sales') {
          const row = await db.sales.get(u.id);
          if (!row) continue;
          const updated = {
            ...row,
            initial_paid: u.initial_paid,
            updated_at: now,
            sync_status: 'pending' as const,
          };
          await db.sales.put(updated);
          await enqueueSync(
            'sales',
            row.id,
            'update',
            updated as unknown as Record<string, unknown>,
            migrationUserFor(row.business_id, row.created_by),
          );
          walkInApplied++;
        } else {
          const row = await db.purchases.get(u.id);
          if (!row) continue;
          const updated = {
            ...row,
            initial_paid: u.initial_paid,
            updated_at: now,
            sync_status: 'pending' as const,
          };
          await db.purchases.put(updated);
          await enqueueSync(
            'purchases',
            row.id,
            'update',
            updated as unknown as Record<string, unknown>,
            migrationUserFor(row.business_id, row.created_by),
          );
          walkInApplied++;
        }
      }
    });
    appliedUpdates += walkInApplied;
  }

  const result: MigrationResult = {
    parties: finalParties,
    orphans: plan.orphans,
    skipped: plan.skipped,
    summary: {
      totalParties: finalParties.length,
      migrated: finalParties.filter((p) => p.status === 'migrated').length,
      already_migrated: finalParties.filter((p) => p.status === 'already_migrated').length,
      needs_review: finalParties.filter((p) => p.status === 'needs_review').length,
      appliedUpdates,
      orphans: plan.orphans.length,
      skipped: plan.skipped.length,
    },
    walkInUpdates: walkInApplied,
  };

  try {
    if (typeof localStorage !== 'undefined' && typeof localStorage.setItem === 'function') {
      localStorage.setItem(MIGRATION_REPORT_STORAGE_KEY, JSON.stringify(result));
    }
  } catch {
    // ignore storage quota/unavailable errors
  }

  return result;
}

export async function ensureMigrated(): Promise<MigrationResult | null> {
  const missing = await countBillsMissingInitialPaid();
  if (missing.sales === 0 && missing.purchases === 0) return null;
  return runInitialPaidMigration();
}
