import { db } from '../../db/database';
import { resolveLineUnitAndPackSize, toBasePieces } from '../../lib/eggUnits';
import { addDaysISODate, getTodayISODate } from '../../lib/formatters';
import { generateUUID } from '../../lib/uuid';
import type {
  CurrentUser,
  SaleItemRecord,
  SaleRecord,
  SaleWithComputedStatus,
  StockMovementRecord,
} from '../../types/models';
import type { CreateSaleInput, ISaleRepo, SaleDetailData } from '../interfaces';
import {
  assertDerivedDate,
  assertEntryDate,
  assertPermission,
  buildCreateMeta,
  buildUpdateMeta,
  computeSaleStatus,
  deriveStoredBillStatus,
  enqueueSync,
  getNextBillNumber,
  reserveManualBillNumber,
  resolveProduct,
} from './helpers';

export class DexieSaleRepo implements ISaleRepo {
  async getAll(includeVoid = false): Promise<SaleWithComputedStatus[]> {
    const rows = await db.sales.filter((s) => includeVoid || s.deleted_at === null).toArray();
    return rows
      .map((s) => ({ ...s, computed_status: computeSaleStatus(s) }))
      .sort((a, b) => b.bill_date.localeCompare(a.bill_date) || b.created_at.localeCompare(a.created_at));
  }

  async getByDateRange(startDate: string, endDate: string): Promise<SaleWithComputedStatus[]> {
    const rows = await db.sales
      .where('bill_date')
      .between(startDate, endDate, true, true)
      .filter((s) => s.deleted_at === null)
      .toArray();
    return rows
      .map((s) => ({ ...s, computed_status: computeSaleStatus(s) }))
      .sort((a, b) => b.bill_date.localeCompare(a.bill_date) || b.created_at.localeCompare(a.created_at));
  }

  async getByIdWithItems(id: string, includeVoid = false): Promise<SaleDetailData | null> {
    const sale = await db.sales.get(id);
    if (!sale || (sale.deleted_at !== null && !includeVoid)) return null;

    const items = await db.sale_items
      .where('sale_id')
      .equals(id)
      // Voided bills keep their lines visible (items are soft-deleted together with the bill).
      .filter((i) => sale.deleted_at !== null || i.deleted_at === null)
      .toArray();

    return {
      sale: { ...sale, computed_status: computeSaleStatus(sale) },
      items,
    };
  }

  async getSaleMovementPieces(saleId: string): Promise<number> {
    const movs = await db.stock_movements
      .where('reference_id')
      .equals(saleId)
      .filter((m) => m.deleted_at === null && m.reference_type === 'sale')
      .toArray();
    return movs.reduce((sum, m) => sum + Math.abs(m.quantity), 0);
  }

  async createSale(input: CreateSaleInput, user: CurrentUser): Promise<SaleRecord> {
    assertPermission(user, 'sale:create');
    if (input.items.length === 0) {
      throw new Error('At least one item is required.');
    }

    const billDate = input.bill_date || getTodayISODate();
    const dueDate = input.due_date || addDaysISODate(billDate, 7);
    assertEntryDate(billDate, 'bill date');
    assertDerivedDate(dueDate, 'due date', billDate, 'bill date');

    return db.transaction(
      'rw',
      [db.sales, db.sale_items, db.stock_movements, db.customers, db.products, db.counters, db.estimates, db.sync_queue],
      async () => {
        const customer = await db.customers.get(input.customer_id);
        if (!customer || customer.deleted_at !== null) {
          throw new Error('Customer not found');
        }

        const billNo = input.manual_number?.trim()
          ? (await reserveManualBillNumber('sale', input.manual_number.trim(), undefined, user.business_id), input.manual_number.trim())
          : await getNextBillNumber('sale', user);
        const saleId = generateUUID();
        const meta = buildCreateMeta(user);

        let totalAmount = 0;
        const saleItems: SaleItemRecord[] = [];
        const stockMovements: StockMovementRecord[] = [];

        for (const line of input.items) {
          const product = await resolveProduct(line.product_id);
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
          const { unit, packSize } = resolveLineUnitAndPackSize(line.unit, line.pack_size);
          const quantityBase = toBasePieces(qty, unit, packSize);
          totalAmount += lineTotal;

          const itemRecord: SaleItemRecord = {
            id: generateUUID(),
            sale_id: saleId,
            product_id: product.id,
            product_name: product.name,
            unit,
            quantity: qty,
            pack_size: packSize,
            quantity_base: quantityBase,
            rate,
            standard_rate: line.standard_rate ?? null,
            line_total: lineTotal,
            ...meta,
          };
          saleItems.push(itemRecord);

          // Signed delta: out = negative (in base pieces)
          const movement: StockMovementRecord = {
            id: generateUUID(),
            product_id: product.id,
            type: 'out',
            quantity: -quantityBase,
            reason: 'sale',
            reference_id: saleId,
            reference_type: 'sale',
            party_name: `Sale - ${customer.name}`,
            movement_date: billDate,
            note: billNo,
            ...meta,
          };
          stockMovements.push(movement);
        }

        const discountAmount = Math.max(0, Math.round(input.discount_amount ?? 0));
        if (discountAmount > totalAmount) {
          throw new Error(`Discount (PKR ${discountAmount}) cannot exceed subtotal (PKR ${totalAmount})`);
        }
        totalAmount -= discountAmount;
        const paidRaw = Math.round(input.paid_amount);
        if (paidRaw < 0 || paidRaw > totalAmount) {
          throw new Error(`Paid amount cannot exceed bill total (PKR ${totalAmount})`);
        }
        const paidAmount = paidRaw;
        const balanceAmount = totalAmount - paidAmount;

        const saleRecord: SaleRecord = {
          id: saleId,
          bill_no: billNo,
          customer_id: customer.id,
          customer_name: customer.name,
          bill_date: billDate,
          due_date: dueDate,
          total_amount: totalAmount,
          discount_amount: discountAmount,
          paid_amount: paidAmount,
          balance_amount: balanceAmount,
          status: deriveStoredBillStatus(totalAmount, paidAmount),
          notes: input.notes?.trim() ?? '',
          ...meta,
        };

        await db.sales.add(saleRecord);
        await db.sale_items.bulkAdd(saleItems);
        await db.stock_movements.bulkAdd(stockMovements);

        await enqueueSync('sales', saleRecord.id, 'create', saleRecord as unknown as Record<string, unknown>, user);
        for (const item of saleItems) {
          await enqueueSync('sale_items', item.id, 'create', item as unknown as Record<string, unknown>, user);
        }
        for (const m of stockMovements) {
          await enqueueSync('stock_movements', m.id, 'create', m as unknown as Record<string, unknown>, user);
        }

        if (input.from_estimate_id) {
          const est = await db.estimates.get(input.from_estimate_id);
          if (est && est.deleted_at === null) {
            const estPatch = {
              status: 'converted' as const,
              converted_sale_id: saleRecord.id,
              ...buildUpdateMeta(),
            };
            await db.estimates.update(est.id, estPatch);
            await enqueueSync(
              'estimates',
              est.id,
              'update',
              { ...est, ...estPatch } as unknown as Record<string, unknown>,
              user
            );
          }
        }

        return saleRecord;
      }
    );
  }

  async updateSale(id: string, input: CreateSaleInput, user: CurrentUser): Promise<SaleRecord> {
    assertPermission(user, 'sale:update');
    if (input.items.length === 0) {
      throw new Error('At least one item is required.');
    }

    return db.transaction(
      'rw',
      [db.sales, db.sale_items, db.stock_movements, db.customers, db.products, db.sync_queue],
      async () => {
        const existing = await db.sales.get(id);
        if (!existing || existing.deleted_at !== null) {
          throw new Error('Sale bill not found');
        }

        const customer = await db.customers.get(input.customer_id);
        if (!customer || customer.deleted_at !== null) {
          throw new Error('Customer not found');
        }

        const now = new Date().toISOString();
        const billDate = input.bill_date || existing.bill_date;
        const dueDate = input.due_date || existing.due_date;
        assertEntryDate(billDate, 'bill date');
        assertDerivedDate(dueDate, 'due date', billDate, 'bill date');

        // Resolve bill_no: allow changing to a manual number on edit
        let billNo = existing.bill_no;
        if (input.manual_number?.trim() && input.manual_number.trim() !== existing.bill_no) {
          await reserveManualBillNumber('sale', input.manual_number.trim(), existing.id, user.business_id);
          billNo = input.manual_number.trim();
        }

        // Soft-delete previous sale_items and linked stock_movements atomically
        const oldItems = await db.sale_items
          .where('sale_id')
          .equals(id)
          .filter((i) => i.deleted_at === null)
          .toArray();
        for (const oldItem of oldItems) {
          const delPatch = { deleted_at: now, ...buildUpdateMeta() };
          await db.sale_items.update(oldItem.id, delPatch);
          await enqueueSync('sale_items', oldItem.id, 'delete', { ...oldItem, ...delPatch } as unknown as Record<string, unknown>, user);
        }

        const oldMovements = await db.stock_movements
          .where('reference_id')
          .equals(id)
          .filter((m) => m.deleted_at === null)
          .toArray();
        for (const oldMov of oldMovements) {
          const delPatch = { deleted_at: now, ...buildUpdateMeta() };
          await db.stock_movements.update(oldMov.id, delPatch);
          await enqueueSync('stock_movements', oldMov.id, 'delete', { ...oldMov, ...delPatch } as unknown as Record<string, unknown>, user);
        }

        // Create new sale_items and new signed stock_movements
        const meta = buildCreateMeta(user);
        let totalAmount = 0;
        const newItems: SaleItemRecord[] = [];
        const newMovements: StockMovementRecord[] = [];

        for (const line of input.items) {
          const product = await resolveProduct(line.product_id);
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
          const { unit, packSize } = resolveLineUnitAndPackSize(line.unit, line.pack_size);
          const quantityBase = toBasePieces(qty, unit, packSize);
          totalAmount += lineTotal;

          newItems.push({
            id: generateUUID(),
            sale_id: id,
            product_id: product.id,
            product_name: product.name,
            unit,
            quantity: qty,
            pack_size: packSize,
            quantity_base: quantityBase,
            rate,
            standard_rate: line.standard_rate ?? null,
            line_total: lineTotal,
            ...meta,
          });

          newMovements.push({
            id: generateUUID(),
            product_id: product.id,
            type: 'out',
            quantity: -quantityBase,
            reason: 'sale',
            reference_id: id,
            reference_type: 'sale',
            party_name: `Sale - ${customer.name}`,
            movement_date: billDate,
            note: billNo,
            ...meta,
          });
        }

        const discountAmount = Math.max(0, Math.round(input.discount_amount ?? 0));
        if (discountAmount > totalAmount) {
          throw new Error(`Discount (PKR ${discountAmount}) cannot exceed subtotal (PKR ${totalAmount})`);
        }
        totalAmount -= discountAmount;
        const paidRaw2 = Math.round(input.paid_amount);
        if (paidRaw2 < 0 || paidRaw2 > totalAmount) {
          throw new Error(`Paid amount cannot exceed bill total (PKR ${totalAmount})`);
        }
        const paidAmount = paidRaw2;
        const balanceAmount = totalAmount - paidAmount;

        const patch = {
          bill_no: billNo,
          customer_id: customer.id,
          customer_name: customer.name,
          bill_date: billDate,
          due_date: dueDate,
          total_amount: totalAmount,
          discount_amount: discountAmount,
          paid_amount: paidAmount,
          balance_amount: balanceAmount,
          status: deriveStoredBillStatus(totalAmount, paidAmount),
          notes: input.notes?.trim() ?? existing.notes,
          ...buildUpdateMeta(),
        };

        const updatedSale: SaleRecord = { ...existing, ...patch };
        await db.sales.update(id, patch);
        await db.sale_items.bulkAdd(newItems);
        await db.stock_movements.bulkAdd(newMovements);

        await enqueueSync('sales', id, 'update', updatedSale as unknown as Record<string, unknown>, user);
        for (const item of newItems) {
          await enqueueSync('sale_items', item.id, 'create', item as unknown as Record<string, unknown>, user);
        }
        for (const m of newMovements) {
          await enqueueSync('stock_movements', m.id, 'create', m as unknown as Record<string, unknown>, user);
        }

        return updatedSale;
      }
    );
  }

  async softDelete(id: string, user: CurrentUser): Promise<void> {
    assertPermission(user, 'sale:delete');
    const now = new Date().toISOString();

    await db.transaction(
      'rw',
      [db.sales, db.sale_items, db.stock_movements, db.sync_queue],
      async () => {
        const existing = await db.sales.get(id);
        if (!existing || existing.deleted_at !== null) return;

        const delPatch = { deleted_at: now, ...buildUpdateMeta() };
        await db.sales.update(id, delPatch);
        await enqueueSync('sales', id, 'delete', { ...existing, ...delPatch } as unknown as Record<string, unknown>, user);

        const items = await db.sale_items
          .where('sale_id')
          .equals(id)
          .filter((i) => i.deleted_at === null)
          .toArray();
        for (const item of items) {
          await db.sale_items.update(item.id, delPatch);
          await enqueueSync('sale_items', item.id, 'delete', { ...item, ...delPatch } as unknown as Record<string, unknown>, user);
        }

        // Soft-delete linked stock movements in the same transaction
        const movements = await db.stock_movements
          .where('reference_id')
          .equals(id)
          .filter((m) => m.deleted_at === null)
          .toArray();
        for (const mov of movements) {
          await db.stock_movements.update(mov.id, delPatch);
          await enqueueSync('stock_movements', mov.id, 'delete', { ...mov, ...delPatch } as unknown as Record<string, unknown>, user);
        }
      }
    );
  }
}

  // Note: getLastCustomerRate helper is exposed on DexieSaleRepo via prototype or method
