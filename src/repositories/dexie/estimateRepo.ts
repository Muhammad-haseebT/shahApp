import { db } from '../../db/database';
import { getUnitPackSize, normalizeEggUnit, toBasePieces } from '../../lib/eggUnits';
import { addDaysISODate, getTodayISODate } from '../../lib/formatters';
import { getInvoiceSettings } from '../../lib/invoiceSettings';
import { generateUUID } from '../../lib/uuid';
import type { CurrentUser, EstimateItemRecord, EstimateRecord } from '../../types/models';
import type { CreateEstimateInput, EstimateDetailData, IEstimateRepo } from '../interfaces';
import {
  assertDerivedDate,
  assertEntryDate,
  assertPermission,
  buildCreateMeta,
  buildUpdateMeta,
  enqueueSync,
  getNextBillNumber,
  reserveManualBillNumber,
} from './helpers';

export class DexieEstimateRepo implements IEstimateRepo {
  async getAll(includeVoid = false): Promise<EstimateRecord[]> {
    const rows = await db.estimates.filter((e) => includeVoid || e.deleted_at === null).toArray();
    return rows.sort(
      (a, b) => b.estimate_date.localeCompare(a.estimate_date) || b.created_at.localeCompare(a.created_at)
    );
  }

  async getByIdWithItems(id: string, includeVoid = false): Promise<EstimateDetailData | null> {
    const estimate = await db.estimates.get(id);
    if (!estimate || (estimate.deleted_at !== null && !includeVoid)) return null;

    const items = await db.estimate_items
      .where('estimate_id')
      .equals(id)
      // Voided estimates keep their lines visible (items are soft-deleted together with the estimate).
      .filter((i) => estimate.deleted_at !== null || i.deleted_at === null)
      .toArray();

    return { estimate, items };
  }

  async createEstimate(input: CreateEstimateInput, user: CurrentUser): Promise<EstimateRecord> {
    assertPermission(user, 'sale:create');
    if (input.items.length === 0) {
      throw new Error('At least one item is required.');
    }

    const estimateDate = input.estimate_date || getTodayISODate();
    const validDays = getInvoiceSettings().estimate_valid_days ?? 7;
    const validUntil = input.valid_until || addDaysISODate(estimateDate, validDays);
    assertEntryDate(estimateDate, 'estimate date');
    assertDerivedDate(validUntil, 'valid until', estimateDate, 'estimate date');

    return db.transaction(
      'rw',
      [db.estimates, db.estimate_items, db.customers, db.products, db.counters, db.sync_queue],
      async () => {
        let resolvedName = input.customer_name.trim();
        let resolvedPhone = (input.customer_phone ?? '').trim();
        let resolvedAddress = (input.customer_address ?? '').trim();
        let resolvedCustomerId: string | null = input.customer_id || null;

        if (resolvedCustomerId) {
          const customer = await db.customers.get(resolvedCustomerId);
          if (!customer || customer.deleted_at !== null) {
            throw new Error('Customer not found');
          }
          resolvedName = customer.name;
          if (!resolvedPhone) resolvedPhone = customer.phone;
          if (!resolvedAddress) resolvedAddress = customer.address;
        }
        if (!resolvedName) {
          resolvedName = 'Walk-in Customer';
        }

        const estimateNo = input.manual_number?.trim()
          ? (await reserveManualBillNumber('estimate', input.manual_number.trim(), undefined, user.business_id), input.manual_number.trim())
          : await getNextBillNumber('estimate', user);
        const estimateId = generateUUID();
        const meta = buildCreateMeta(user);

        let totalAmount = 0;
        const estimateItems: EstimateItemRecord[] = [];

        for (const line of input.items) {
          const product = await db.products.get(line.product_id);
          if (!product || product.deleted_at !== null) {
            throw new Error('Product not found');
          }
          if (!Number.isInteger(line.quantity) || line.quantity < 1) {
            throw new Error('Quantity must be a positive integer.');
          }
          if (!Number.isInteger(line.rate) || line.rate < 0) {
            throw new Error('Rate must be a non-negative integer.');
          }
          const qty = line.quantity;
          const rate = line.rate;
          const lineTotal = Math.round(qty * rate);
          const unit = normalizeEggUnit(line.unit);
          if (!unit) {
            throw new Error('Valid unit (crate, tray, or pc) is required.');
          }
          const packSize =
            line.pack_size ?? getUnitPackSize(unit);
          const qtyBase = toBasePieces(qty, unit, packSize);

          totalAmount += lineTotal;
          estimateItems.push({
            id: generateUUID(),
            estimate_id: estimateId,
            product_id: product.id,
            product_name: product.name,
            unit,
            quantity: qty,
            pack_size: packSize,
            quantity_base: qtyBase,
            rate,
            line_total: lineTotal,
            ...meta,
          });
        }

        const estimate: EstimateRecord = {
          id: estimateId,
          estimate_no: estimateNo,
          customer_id: resolvedCustomerId,
          customer_name: resolvedName,
          customer_phone: resolvedPhone,
          customer_address: resolvedAddress,
          estimate_date: estimateDate,
          valid_until: validUntil,
          total_amount: totalAmount,
          notes: input.notes?.trim() ?? '',
          status: 'open',
          converted_sale_id: null,
          ...meta,
        };

        await db.estimates.add(estimate);
        await db.estimate_items.bulkAdd(estimateItems);
        await enqueueSync(
          'estimates',
          estimate.id,
          'create',
          estimate as unknown as Record<string, unknown>,
          user
        );
        for (const item of estimateItems) {
          await enqueueSync(
            'estimate_items',
            item.id,
            'create',
            item as unknown as Record<string, unknown>,
            user
          );
        }

        return estimate;
      }
    );
  }

  async updateEstimate(
    id: string,
    input: CreateEstimateInput,
    user: CurrentUser
  ): Promise<EstimateRecord> {
    assertPermission(user, 'sale:create');
    if (input.items.length === 0) {
      throw new Error('At least one item is required.');
    }

    return db.transaction(
      'rw',
      [db.estimates, db.estimate_items, db.customers, db.products, db.sync_queue],
      async () => {
        const existing = await db.estimates.get(id);
        if (!existing || existing.deleted_at !== null) {
          throw new Error('Estimate not found');
        }

        let resolvedName = input.customer_name.trim();
        let resolvedPhone = (input.customer_phone ?? '').trim();
        let resolvedAddress = (input.customer_address ?? '').trim();
        let resolvedCustomerId: string | null = input.customer_id || null;
        if (resolvedCustomerId) {
          const customer = await db.customers.get(resolvedCustomerId);
          if (!customer || customer.deleted_at !== null) {
            throw new Error('Customer not found');
          }
          resolvedName = customer.name;
          if (!resolvedPhone) resolvedPhone = customer.phone;
          if (!resolvedAddress) resolvedAddress = customer.address;
        }
        if (!resolvedName) resolvedName = 'Walk-in Customer';

        const now = new Date().toISOString();
        const updMeta = buildUpdateMeta();

        const estimateDate = input.estimate_date || existing.estimate_date;
        const validUntil = input.valid_until || existing.valid_until;
        assertEntryDate(estimateDate, 'estimate date');
        assertDerivedDate(validUntil, 'valid until', estimateDate, 'estimate date');

        // Allow changing to a manual estimate number on edit (uniqueness incl. voided/deleted)
        if (input.manual_number?.trim() && input.manual_number.trim() !== existing.estimate_no) {
          await reserveManualBillNumber('estimate', input.manual_number.trim(), existing.id, user.business_id);
        }

        // Soft-delete old items
        const oldItems = await db.estimate_items
          .where('estimate_id')
          .equals(id)
          .filter((i) => i.deleted_at === null)
          .toArray();
        for (const oi of oldItems) {
          const delPatch = { deleted_at: now, ...updMeta };
          await db.estimate_items.update(oi.id, delPatch);
          await enqueueSync(
            'estimate_items',
            oi.id,
            'delete',
            { ...oi, ...delPatch } as unknown as Record<string, unknown>,
            user
          );
        }

        const createMeta = buildCreateMeta(user);
        let totalAmount = 0;
        const newItems: EstimateItemRecord[] = [];
        for (const line of input.items) {
          const product = await db.products.get(line.product_id);
          if (!product || product.deleted_at !== null) {
            throw new Error('Product not found');
          }
          if (!Number.isInteger(line.quantity) || line.quantity < 1) {
            throw new Error('Quantity must be a positive integer.');
          }
          if (!Number.isInteger(line.rate) || line.rate < 0) {
            throw new Error('Rate must be a non-negative integer.');
          }
          const qty = line.quantity;
          const rate = line.rate;
          const lineTotal = Math.round(qty * rate);
          const unit = normalizeEggUnit(line.unit);
          if (!unit) {
            throw new Error('Valid unit (crate, tray, or pc) is required.');
          }
          const packSize =
            line.pack_size ?? getUnitPackSize(unit);
          const qtyBase = toBasePieces(qty, unit, packSize);

          totalAmount += lineTotal;
          newItems.push({
            id: generateUUID(),
            estimate_id: id,
            product_id: product.id,
            product_name: product.name,
            unit,
            quantity: qty,
            pack_size: packSize,
            quantity_base: qtyBase,
            rate,
            line_total: lineTotal,
            ...createMeta,
          });
        }
        await db.estimate_items.bulkAdd(newItems);
        for (const ni of newItems) {
          await enqueueSync(
            'estimate_items',
            ni.id,
            'create',
            ni as unknown as Record<string, unknown>,
            user
          );
        }

        const patch = {
          customer_id: resolvedCustomerId,
          customer_name: resolvedName,
          customer_phone: resolvedPhone,
          customer_address: resolvedAddress,
          estimate_date: estimateDate,
          valid_until: validUntil,
          ...(input.manual_number?.trim() && input.manual_number.trim() !== existing.estimate_no
            ? { estimate_no: input.manual_number.trim() }
            : {}),
          total_amount: totalAmount,
          notes: input.notes?.trim() ?? '',
          ...updMeta,
        };
        const updated: EstimateRecord = { ...existing, ...patch };
        await db.estimates.update(id, patch);
        await enqueueSync(
          'estimates',
          id,
          'update',
          updated as unknown as Record<string, unknown>,
          user
        );
        return updated;
      }
    );
  }

  async markConverted(id: string, saleId: string, user: CurrentUser): Promise<void> {
    assertPermission(user, 'sale:create');
    await db.transaction('rw', [db.estimates, db.sync_queue], async () => {
      const existing = await db.estimates.get(id);
      if (!existing || existing.deleted_at !== null) return;
      const patch = {
        status: 'converted' as const,
        converted_sale_id: saleId,
        ...buildUpdateMeta(),
      };
      await db.estimates.update(id, patch);
      await enqueueSync(
        'estimates',
        id,
        'update',
        { ...existing, ...patch } as unknown as Record<string, unknown>,
        user
      );
    });
  }

  async softDelete(id: string, user: CurrentUser): Promise<void> {
    assertPermission(user, 'sale:delete');
    const now = new Date().toISOString();
    const updMeta = buildUpdateMeta();

    await db.transaction('rw', [db.estimates, db.estimate_items, db.sync_queue], async () => {
      const existing = await db.estimates.get(id);
      if (!existing || existing.deleted_at !== null) return;

      const patch = { deleted_at: now, ...updMeta };
      await db.estimates.update(id, patch);
      await enqueueSync(
        'estimates',
        id,
        'delete',
        { ...existing, ...patch } as unknown as Record<string, unknown>,
        user
      );

      const items = await db.estimate_items
        .where('estimate_id')
        .equals(id)
        .filter((i) => i.deleted_at === null)
        .toArray();
      for (const item of items) {
        const ip = { deleted_at: now, ...updMeta };
        await db.estimate_items.update(item.id, ip);
        await enqueueSync(
          'estimate_items',
          item.id,
          'delete',
          { ...item, ...ip } as unknown as Record<string, unknown>,
          user
        );
      }
    });
  }
}
