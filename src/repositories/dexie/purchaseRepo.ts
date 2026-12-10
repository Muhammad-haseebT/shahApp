import { db } from '../../db/database';
import { resolveLineUnitAndPackSize, toBasePieces } from '../../lib/eggUnits';
import { getTodayISODate } from '../../lib/formatters';
import { generateUUID } from '../../lib/uuid';
import type {
  CurrentUser,
  PurchaseItemRecord,
  PurchaseRecord,
  StockMovementRecord,
} from '../../types/models';
import type { CreatePurchaseInput, IPurchaseRepo, PurchaseDetailData } from '../interfaces';
import { refreshPartyCache } from './partyCache';
import {
  assertEntryDate,
  assertPermission,
  buildCreateMeta,
  buildUpdateMeta,
  deriveStoredBillStatus,
  enqueueSync,
  getNextBillNumber,
  reserveManualBillNumber,
  resolveProduct,
} from './helpers';

export class DexiePurchaseRepo implements IPurchaseRepo {
  async getAll(includeVoid = false): Promise<PurchaseRecord[]> {
    const rows = await db.purchases.filter((p) => includeVoid || p.deleted_at === null).toArray();
    return rows.sort((a, b) => b.bill_date.localeCompare(a.bill_date) || b.created_at.localeCompare(a.created_at));
  }

  async getByDateRange(startDate: string, endDate: string): Promise<PurchaseRecord[]> {
    const rows = await db.purchases
      .where('bill_date')
      .between(startDate, endDate, true, true)
      .filter((p) => p.deleted_at === null)
      .toArray();
    return rows.sort((a, b) => b.bill_date.localeCompare(a.bill_date) || b.created_at.localeCompare(a.created_at));
  }

  async getByIdWithItems(id: string, includeVoid = false): Promise<PurchaseDetailData | null> {
    const purchase = await db.purchases.get(id);
    if (!purchase || (purchase.deleted_at !== null && !includeVoid)) return null;

    const items = await db.purchase_items
      .where('purchase_id')
      .equals(id)
      // Voided bills keep their lines visible (items are soft-deleted together with the bill).
      .filter((i) => purchase.deleted_at !== null || i.deleted_at === null)
      .toArray();

    return { purchase, items };
  }

  async createPurchase(input: CreatePurchaseInput, user: CurrentUser): Promise<PurchaseRecord> {
    assertPermission(user, 'purchase:create');
    if (input.items.length === 0) {
      throw new Error('At least one item is required.');
    }

    const billDate = input.bill_date || getTodayISODate();
    assertEntryDate(billDate, 'bill date');

    return db.transaction(
      'rw',
      [db.purchases, db.purchase_items, db.stock_movements, db.suppliers, db.products, db.counters, db.payments, db.sync_queue],
      async () => {
        const supplier = await db.suppliers.get(input.supplier_id);
        if (!supplier || supplier.deleted_at !== null) {
          throw new Error('Supplier not found');
        }

        const billNo = input.manual_number?.trim()
          ? (await reserveManualBillNumber('purchase', input.manual_number.trim(), undefined, user.business_id), input.manual_number.trim())
          : await getNextBillNumber('purchase', user);
        const purchaseId = generateUUID();
        const meta = buildCreateMeta(user);

        let totalAmount = 0;
        const purchaseItems: PurchaseItemRecord[] = [];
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

          purchaseItems.push({
            id: generateUUID(),
            purchase_id: purchaseId,
            product_id: product.id,
            product_name: product.name,
            unit,
            quantity: qty,
            pack_size: packSize,
            quantity_base: quantityBase,
            rate,
            line_total: lineTotal,
            ...meta,
          });

          // Signed delta: in = positive (in base pieces)
          stockMovements.push({
            id: generateUUID(),
            product_id: product.id,
            type: 'in',
            quantity: quantityBase,
            reason: 'purchase',
            reference_id: purchaseId,
            reference_type: 'purchase',
            party_name: `Purchase - ${supplier.name}`,
            movement_date: billDate,
            note: billNo,
            ...meta,
          });
        }

        const paidRaw = Math.round(input.paid_amount);
        if (paidRaw < 0 || paidRaw > totalAmount) {
          throw new Error(`Paid amount cannot exceed bill total (PKR ${totalAmount})`);
        }
        const paidAmount = paidRaw;
        const balanceAmount = totalAmount - paidAmount;

        const purchaseRecord: PurchaseRecord = {
          id: purchaseId,
          bill_no: billNo,
          supplier_id: supplier.id,
          supplier_name: supplier.name,
          bill_date: billDate,
          total_amount: totalAmount,
          paid_amount: paidAmount,
          // STEP 1a: paid TYPED AT BILLING — authoritative; later payments never touch it.
          initial_paid: paidAmount,
          balance_amount: balanceAmount,
          status: deriveStoredBillStatus(totalAmount, paidAmount),
          notes: input.notes?.trim() ?? '',
          ...meta,
        };

        await db.purchases.add(purchaseRecord);
        await db.purchase_items.bulkAdd(purchaseItems);
        await db.stock_movements.bulkAdd(stockMovements);

        // STEP 1a §4: refresh the party cache from the frozen reference inside
        // this transaction, BEFORE the enqueue (derived writes never enqueue).
        await refreshPartyCache('supplier', supplier.id);
        const finalPurchase = (await db.purchases.get(purchaseId)) ?? purchaseRecord;

        await enqueueSync('purchases', finalPurchase.id, 'create', finalPurchase as unknown as Record<string, unknown>, user);
        for (const item of purchaseItems) {
          await enqueueSync('purchase_items', item.id, 'create', item as unknown as Record<string, unknown>, user);
        }
        for (const m of stockMovements) {
          await enqueueSync('stock_movements', m.id, 'create', m as unknown as Record<string, unknown>, user);
        }

        return finalPurchase;
      }
    );
  }

  async updatePurchase(
    id: string,
    input: CreatePurchaseInput,
    user: CurrentUser
  ): Promise<PurchaseRecord> {
    assertPermission(user, 'purchase:update');
    if (input.items.length === 0) {
      throw new Error('At least one item is required.');
    }

    const existing = await db.purchases.get(id);
    if (!existing || existing.deleted_at !== null) {
      throw new Error('Purchase bill not found');
    }

    const supplier = await db.suppliers.get(input.supplier_id);
    if (!supplier || supplier.deleted_at !== null) {
      throw new Error('Supplier not found');
    }

    const now = new Date().toISOString();
    const billDate = input.bill_date || existing.bill_date;
    assertEntryDate(billDate, 'bill date');

    // Resolve bill_no: allow changing to a manual number on edit
    let billNo = existing.bill_no;
    if (input.manual_number?.trim() && input.manual_number.trim() !== existing.bill_no) {
      await reserveManualBillNumber('purchase', input.manual_number.trim(), existing.id, user.business_id);
      billNo = input.manual_number.trim();
    }

    // ---- Build + validate the NEW bill state BEFORE any write (S1..S4) ----
    const meta = buildCreateMeta(user);
    let totalAmount = 0;
    const newItems: PurchaseItemRecord[] = [];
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
        purchase_id: id,
        product_id: product.id,
        product_name: product.name,
        unit,
        quantity: qty,
        pack_size: packSize,
        quantity_base: quantityBase,
        rate,
        line_total: lineTotal,
        ...meta,
      });

      newMovements.push({
        id: generateUUID(),
        product_id: product.id,
        type: 'in',
        quantity: quantityBase,
        reason: 'purchase',
        reference_id: id,
        reference_type: 'purchase',
        party_name: `Purchase - ${supplier.name}`,
        movement_date: billDate,
        note: billNo,
        ...meta,
      });
    }

    // STEP 1a S1-4: the bill can never be edited DOWN below the paid amount
    // recorded at billing (initial_paid).
    if (existing.initial_paid === undefined || existing.initial_paid === null) {
      throw new Error(
        'Cannot edit this purchase bill because initial_paid is missing. Please run the data migration first.'
      );
    }
    const existingInitialPaid = existing.initial_paid;
    if (totalAmount < existingInitialPaid) {
      throw new Error(
        `Bill total (PKR ${totalAmount}) cannot be lower than the paid amount recorded at billing (PKR ${existingInitialPaid})`
      );
    }

    const paidRaw = Math.round(input.paid_amount);
    if (paidRaw < 0 || paidRaw > totalAmount) {
      throw new Error(`Paid amount cannot exceed bill total (PKR ${totalAmount})`);
    }
    const paidAmount = paidRaw;
    const balanceAmount = totalAmount - paidAmount;
    const initialPaid = paidAmount;

    // ---- Did anything actually change? (J4c rule 1a) ----------------------
    const headerChanged =
      existing.supplier_id !== input.supplier_id ||
      existing.supplier_name !== supplier.name ||
      existing.bill_no !== billNo ||
      existing.bill_date !== billDate ||
      existing.notes !== (input.notes?.trim() ?? existing.notes);

    const oldItems = await db.purchase_items
      .where('purchase_id')
      .equals(id)
      .filter((i) => i.deleted_at === null)
      .toArray();
    const lineKey = (i: { product_id: string; unit: string; pack_size?: number | null; quantity: number; rate: number }) =>
      `${i.product_id}|${i.unit}|${i.pack_size ?? ''}|${i.quantity}|${i.rate}`;
    const oldKeys = oldItems.map(lineKey).sort();
    const newKeys = newItems.map(lineKey).sort();
    const itemsChanged = oldKeys.length !== newKeys.length || oldKeys.some((k, i) => k !== newKeys[i]);
    const initialChanged = initialPaid !== existingInitialPaid;
    const changed = headerChanged || itemsChanged || initialChanged;

    if (!changed) {
      // No-change save (rule 1a / J4c): no item/movement rewrite, no enqueue.
      // ('rw' so a stale legacy cache CAN be repaired; zero puts when current.)
      await db.transaction('rw', [db.purchases, db.suppliers, db.payments], () =>
        refreshPartyCache('supplier', existing.supplier_id)
      );
      return (await db.purchases.get(id)) ?? existing;
    }

    return db.transaction(
      'rw',
      [db.purchases, db.purchase_items, db.stock_movements, db.suppliers, db.products, db.sync_queue, db.payments],
      async () => {
        const patch: Partial<PurchaseRecord> = {
          bill_no: billNo,
          total_amount: totalAmount,
          paid_amount: paidAmount,
          initial_paid: initialPaid,
          balance_amount: balanceAmount,
          status: deriveStoredBillStatus(totalAmount, paidAmount),
          ...buildUpdateMeta(),
        };
        if (headerChanged) {
          patch.supplier_id = supplier.id;
          patch.supplier_name = supplier.name;
          patch.bill_date = billDate;
          patch.notes = input.notes?.trim() ?? existing.notes;
        }
        await db.purchases.update(id, patch);

        if (itemsChanged) {
          for (const oldItem of oldItems) {
            const delPatch = { deleted_at: now, ...buildUpdateMeta() };
            await db.purchase_items.update(oldItem.id, delPatch);
            await enqueueSync('purchase_items', oldItem.id, 'delete', { ...oldItem, ...delPatch } as unknown as Record<string, unknown>, user);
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

          await db.purchase_items.bulkAdd(newItems);
          await db.stock_movements.bulkAdd(newMovements);
          for (const item of newItems) {
            await enqueueSync('purchase_items', item.id, 'create', item as unknown as Record<string, unknown>, user);
          }
          for (const m of newMovements) {
            await enqueueSync('stock_movements', m.id, 'create', m as unknown as Record<string, unknown>, user);
          }
        } else if (headerChanged && (existing.bill_date !== billDate || existing.supplier_name !== supplier.name)) {
          // Header-only change: move the existing movements in place.
          const oldMovements = await db.stock_movements
            .where('reference_id')
            .equals(id)
            .filter((m) => m.deleted_at === null)
            .toArray();
          for (const mv of oldMovements) {
            const mPatch = {
              movement_date: billDate,
              party_name: `Purchase - ${supplier.name}`,
              ...buildUpdateMeta(),
            };
            await db.stock_movements.update(mv.id, mPatch);
            await enqueueSync('stock_movements', mv.id, 'update', { ...mv, ...mPatch } as unknown as Record<string, unknown>, user);
          }
        }

        // Derived cache refresh INSIDE the mutation transaction (§4).
        await refreshPartyCache('supplier', supplier.id);
        if (supplier.id !== existing.supplier_id) {
          await refreshPartyCache('supplier', existing.supplier_id);
        }

        const finalPurchase = (await db.purchases.get(id)) ?? { ...existing, ...patch };
        await enqueueSync('purchases', id, 'update', finalPurchase as unknown as Record<string, unknown>, user);
        return finalPurchase;
      }
    );
  }

  async softDelete(id: string, user: CurrentUser): Promise<void> {
    assertPermission(user, 'purchase:delete');
    const now = new Date().toISOString();

    await db.transaction(
      'rw',
      [db.purchases, db.purchase_items, db.stock_movements, db.suppliers, db.payments, db.sync_queue],
      async () => {
        const existing = await db.purchases.get(id);
        if (!existing || existing.deleted_at !== null) return;

        const delPatch = { deleted_at: now, ...buildUpdateMeta() };
        await db.purchases.update(id, delPatch);
        await enqueueSync('purchases', id, 'delete', { ...existing, ...delPatch } as unknown as Record<string, unknown>, user);

        const items = await db.purchase_items
          .where('purchase_id')
          .equals(id)
          .filter((i) => i.deleted_at === null)
          .toArray();
        for (const item of items) {
          await db.purchase_items.update(item.id, delPatch);
          await enqueueSync('purchase_items', item.id, 'delete', { ...item, ...delPatch } as unknown as Record<string, unknown>, user);
        }

        const movements = await db.stock_movements
          .where('reference_id')
          .equals(id)
          .filter((m) => m.deleted_at === null)
          .toArray();
        for (const mov of movements) {
          await db.stock_movements.update(mov.id, delPatch);
          await enqueueSync('stock_movements', mov.id, 'delete', { ...mov, ...delPatch } as unknown as Record<string, unknown>, user);
        }

        // STEP 1a §6 (void freeze): the voided bill is excluded from the ledger
        // inputs AND is never a refresh write target — its stored
        // paid/balance/status stay frozen. The rest of the party recomputes here.
        await refreshPartyCache('supplier', existing.supplier_id);
      }
    );
  }
}
