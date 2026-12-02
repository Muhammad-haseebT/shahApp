import { db } from '../../db/database';
import { generateUUID } from '../../lib/uuid';
import type { CurrentUser, ExpenseRecord } from '../../types/models';
import type { ExpenseInput, IExpenseRepo } from '../interfaces';
import { assertEntryDate, assertPermission, buildCreateMeta, buildUpdateMeta, enqueueSync } from './helpers';

export class DexieExpenseRepo implements IExpenseRepo {
  async getAll(includeVoid = false): Promise<ExpenseRecord[]> {
    const rows = await db.expenses.filter((e) => includeVoid || e.deleted_at === null).toArray();
    return rows.sort((a, b) => b.expense_date.localeCompare(a.expense_date) || b.created_at.localeCompare(a.created_at));
  }

  async getByDateRange(startDate: string, endDate: string): Promise<ExpenseRecord[]> {
    const rows = await db.expenses
      .where('expense_date')
      .between(startDate, endDate, true, true)
      .filter((e) => e.deleted_at === null)
      .toArray();
    return rows.sort((a, b) => b.expense_date.localeCompare(a.expense_date) || b.created_at.localeCompare(a.created_at));
  }

  async getById(id: string, includeVoid = false): Promise<ExpenseRecord | null> {
    const row = await db.expenses.get(id);
    if (!row || (row.deleted_at !== null && !includeVoid)) return null;
    return row;
  }

  async create(input: ExpenseInput, user: CurrentUser): Promise<ExpenseRecord> {
    assertPermission(user, 'expense:create');
    assertEntryDate(input.expense_date, 'expense date');
    const record: ExpenseRecord = {
      id: generateUUID(),
      category: input.category,
      amount: Math.max(1, Math.round(input.amount)),
      expense_date: input.expense_date,
      note: input.note?.trim() ?? '',
      ...buildCreateMeta(user),
    };

    await db.transaction('rw', [db.expenses, db.sync_queue], async () => {
      await db.expenses.add(record);
      await enqueueSync(
        'expenses',
        record.id,
        'create',
        record as unknown as Record<string, unknown>,
        user
      );
    });

    return record;
  }

  async update(id: string, input: ExpenseInput, user: CurrentUser): Promise<ExpenseRecord> {
    assertPermission(user, 'expense:update');
    assertEntryDate(input.expense_date, 'expense date');

    return db.transaction('rw', [db.expenses, db.sync_queue], async () => {
      const existing = await db.expenses.get(id);
      if (!existing || existing.deleted_at !== null) {
        throw new Error('Expense not found');
      }

      const patch = {
        category: input.category,
        amount: Math.max(1, Math.round(input.amount)),
        expense_date: input.expense_date,
        note: input.note?.trim() ?? '',
        ...buildUpdateMeta(),
      };

      const updated: ExpenseRecord = { ...existing, ...patch };
      await db.expenses.update(id, patch);
      await enqueueSync(
        'expenses',
        id,
        'update',
        updated as unknown as Record<string, unknown>,
        user
      );
      return updated;
    });
  }

  async softDelete(id: string, user: CurrentUser): Promise<void> {
    assertPermission(user, 'expense:delete');
    const now = new Date().toISOString();

    await db.transaction('rw', [db.expenses, db.sync_queue], async () => {
      const existing = await db.expenses.get(id);
      if (!existing || existing.deleted_at !== null) return;
      const patch = { deleted_at: now, ...buildUpdateMeta() };
      await db.expenses.update(id, patch);
      await enqueueSync(
        'expenses',
        id,
        'delete',
        { ...existing, ...patch } as unknown as Record<string, unknown>,
        user
      );
    });
  }
}
