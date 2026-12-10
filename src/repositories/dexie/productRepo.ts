import { db } from '../../db/database';
import { getLowStockThresholdPieces, getUnitPackSize } from '../../lib/eggUnits';
import { getTodayISODate } from '../../lib/formatters';
import { generateUUID } from '../../lib/uuid';
import type {
  CurrentUser,
  ProductRecord,
  ProductWithStock,
  StockMovementRecord,
} from '../../types/models';
import type {
  AddStockMovementInput,
  CreateProductInput,
  IProductRepo,
} from '../interfaces';
import { assertEntryDate, assertPermission, buildCreateMeta, buildUpdateMeta, enqueueSync, getStockAsOf as getStockAsOfHelper, resolveProduct } from './helpers';

function computeProductStock(
  product: ProductRecord,
  movements: StockMovementRecord[]
): ProductWithStock {
  let stockQty = 0;
  let stockIn = 0;
  let stockOut = 0;

  for (const m of movements) {
    stockQty += m.quantity;
    if (m.quantity > 0) {
      stockIn += m.quantity;
    } else if (m.quantity < 0) {
      stockOut += Math.abs(m.quantity);
    }
  }

  const threshold = getLowStockThresholdPieces();
  const isLowStock = threshold > 0 && stockQty <= threshold;
  const stockRatio =
    threshold > 0
      ? Math.max(0, Math.min(1, stockQty / (threshold * 2)))
      : 1;

  return {
    ...product,
    stock_qty: stockQty,
    stock_in: stockIn,
    stock_out: stockOut,
    is_low_stock: isLowStock,
    stock_ratio: stockRatio,
  };
}

export class DexieProductRepo implements IProductRepo {
  async getAllWithStock(): Promise<ProductWithStock[]> {
    return db.transaction('r', [db.products, db.stock_movements], async () => {
      const [products, movements] = await Promise.all([
        db.products.filter((p) => p.deleted_at === null).toArray(),
        db.stock_movements.filter((m) => m.deleted_at === null).toArray(),
      ]);

      const movementsByProduct = new Map<string, StockMovementRecord[]>();
      for (const m of movements) {
        const list = movementsByProduct.get(m.product_id) ?? [];
        list.push(m);
        movementsByProduct.set(m.product_id, list);
      }

      return products
        .map((p) => computeProductStock(p, movementsByProduct.get(p.id) ?? []))
        .sort((a, b) => a.name.localeCompare(b.name));
    });
  }

  async getByIdWithStock(id: string): Promise<ProductWithStock | null> {
    const product = await resolveProduct(id);
    if (!product || product.deleted_at !== null) return null;

    const movements = (
      await db.stock_movements
        .where('product_id')
        .equals(product.id)
        .toArray()
    ).filter((m) => m.deleted_at === null);

    return computeProductStock(product, movements);
  }

  async getMovementsByProduct(productId: string): Promise<StockMovementRecord[]> {
    const resolved = await resolveProduct(productId);
    const targetId = resolved?.id ?? productId;
    const rows = (
      await db.stock_movements
        .where('product_id')
        .equals(targetId)
        .toArray()
    ).filter((m) => m.deleted_at === null);

    return rows.sort((a, b) => b.movement_date.localeCompare(a.movement_date) || b.created_at.localeCompare(a.created_at));
  }

  async createItemOrStockEntry(
    input: CreateProductInput,
    user: CurrentUser
  ): Promise<ProductRecord> {
    assertPermission(user, 'product:create');
    assertEntryDate(input.movement_date ?? getTodayISODate(), 'entry date');

    const trimmedName = input.name.trim();
    const lookupName = trimmedName.toLowerCase() === 'egg' ? 'full' : trimmedName.toLowerCase();
    const existing = await db.products
      .filter((p) => p.deleted_at === null && p.name.toLowerCase() === lookupName)
      .first();

    const absQty = Math.abs(input.quantity);
    let signedQty = absQty;
    let type: 'in' | 'out' | 'adjust' = 'in';
    let reason: 'opening' | 'correction' = 'opening';

    if (input.entry_type === 'stock_out') {
      signedQty = -absQty;
      type = 'out';
      reason = 'correction';
    } else if (input.entry_type === 'correction') {
      signedQty = input.quantity;
      type = 'adjust';
      reason = 'correction';
    }

    return db.transaction('rw', [db.products, db.stock_movements, db.sync_queue], async () => {
      let product = existing;
      if (!product) {
        product = {
          id: generateUUID(),
          name: trimmedName,
          sku: `EGG-${Date.now().toString().slice(-4)}`,
          unit: input.unit,
          default_sale_rate: Math.round(input.default_sale_rate ?? 0),
          default_purchase_rate: Math.round(input.default_purchase_rate ?? 0),
          reorder_level: input.reorder_level ?? 25,
          note: input.note?.trim() ?? '',
          ...buildCreateMeta(user),
        };
        await db.products.add(product);
        await enqueueSync(
          'products',
          product.id,
          'create',
          product as unknown as Record<string, unknown>,
          user
        );
      }

      if (signedQty !== 0) {
        const movement: StockMovementRecord = {
          id: generateUUID(),
          product_id: product.id,
          type,
          quantity: signedQty,
          reason,
          reference_id: null,
          reference_type: 'manual',
          party_name: input.note?.trim() || (type === 'in' ? 'Stock In' : 'Stock Adjustment'),
          movement_date: input.movement_date ?? getTodayISODate(),
          note: input.note?.trim() ?? '',
          ...buildCreateMeta(user),
        };
        await db.stock_movements.add(movement);
        await enqueueSync(
          'stock_movements',
          movement.id,
          'create',
          movement as unknown as Record<string, unknown>,
          user
        );
      }

      return product;
    });
  }

  async addStockMovement(
    input: AddStockMovementInput,
    user: CurrentUser
  ): Promise<StockMovementRecord> {
    assertPermission(user, 'stock:adjust');
    assertEntryDate(input.movement_date, 'entry date');
    const product = await resolveProduct(input.product_id);
    if (!product) {
      throw new Error('Product not found.');
    }

    const signedQuantity =
      input.type === 'in'
        ? Math.abs(input.quantity)
        : input.type === 'out'
          ? -Math.abs(input.quantity)
          : input.quantity;

    const movement: StockMovementRecord = {
      id: generateUUID(),
      product_id: product.id,
      type: input.type,
      quantity: signedQuantity,
      reason: input.reason,
      reference_id: null,
      reference_type: 'manual',
      party_name: input.party_name,
      movement_date: input.movement_date,
      note: input.note?.trim() ?? '',
      ...buildCreateMeta(user),
    };

    await db.transaction('rw', [db.stock_movements, db.sync_queue], async () => {
      await db.stock_movements.add(movement);
      await enqueueSync(
        'stock_movements',
        movement.id,
        'create',
        movement as unknown as Record<string, unknown>,
        user
      );
    });

    return movement;
  }

  async getStockAsOf(productId: string, asOfDate: string): Promise<number> {
    const resolved = await resolveProduct(productId);
    return getStockAsOfHelper(resolved?.id ?? productId, asOfDate);
  }

  async checkStockLedgerIntegrity(): Promise<{ ok: boolean; issues: string[] }> {
    const issues: string[] = [];
    const movements = await db.stock_movements.filter((m) => m.deleted_at === null).toArray();
    const sales = await db.sales.filter((s) => s.deleted_at === null).toArray();
    const purchases = await db.purchases.filter((p) => p.deleted_at === null).toArray();
    const saleItems = await db.sale_items.filter((i) => i.deleted_at === null).toArray();
    const purchaseItems = await db.purchase_items.filter((i) => i.deleted_at === null).toArray();

    const saleMap = new Map(sales.map((s) => [s.id, s]));
    const purchaseMap = new Map(purchases.map((p) => [p.id, p]));

    for (const m of movements) {
      if (!Number.isFinite(m.quantity) || !Number.isInteger(m.quantity)) {
        issues.push(`Movement ${m.id} has non-integer quantity: ${m.quantity}`);
      }
      if (m.type === 'out' && m.quantity > 0) {
        issues.push(`Movement ${m.id} has type 'out' with positive quantity: ${m.quantity}`);
      }
      if (m.type === 'in' && m.quantity < 0) {
        issues.push(`Movement ${m.id} has type 'in' with negative quantity: ${m.quantity}`);
      }
      if (m.reference_type === 'sale' && m.reference_id && !saleMap.has(m.reference_id)) {
        issues.push(`Stock movement ${m.id} points to missing or deleted sale ${m.reference_id}`);
      }
      if (m.reference_type === 'purchase' && m.reference_id && !purchaseMap.has(m.reference_id)) {
        issues.push(`Stock movement ${m.id} points to missing or deleted purchase ${m.reference_id}`);
      }
    }

    const trayPackSize = getUnitPackSize('tray');
    const checkLineIntegrity = (
      line: { id: string; unit?: string; pack_size?: number; quantity: number; quantity_base?: number },
      label: string
    ) => {
      const packSize = line.pack_size ?? 1;
      if (line.unit === 'crate' && packSize <= trayPackSize) {
        issues.push(`${label} ${line.id} crate pack_size (${packSize}) must be > tray pack_size (${trayPackSize})`);
      }
      if (line.quantity_base !== undefined && line.quantity_base !== line.quantity * packSize) {
        issues.push(`${label} ${line.id} quantity_base (${line.quantity_base}) != quantity (${line.quantity}) x pack_size (${packSize})`);
      }
    };

    for (const s of sales) {
      const lines = saleItems.filter((i) => i.sale_id === s.id);
      lines.forEach((l) => checkLineIntegrity(l, `Sale ${s.bill_no} line`));
      const lineTotalSum = lines.reduce((sum, l) => sum + l.line_total, 0);
      const expectedTotal = lineTotalSum - (s.discount_amount ?? 0);
      if (s.total_amount !== expectedTotal) {
        issues.push(`Sale ${s.bill_no} total (${s.total_amount}) does not match lines sum minus discount (${expectedTotal})`);
      }
      const expectedPieces = -lines.reduce((sum, l) => sum + (l.quantity_base ?? l.quantity), 0);
      const actualPieces = movements
        .filter((m) => m.reference_type === 'sale' && m.reference_id === s.id)
        .reduce((sum, m) => sum + m.quantity, 0);
      if (actualPieces !== expectedPieces) {
        issues.push(`Sale ${s.bill_no} stock movements (${actualPieces}) != expected (${expectedPieces})`);
      }
    }

    for (const p of purchases) {
      const lines = purchaseItems.filter((i) => i.purchase_id === p.id);
      lines.forEach((l) => checkLineIntegrity(l, `Purchase ${p.bill_no} line`));
      const lineTotalSum = lines.reduce((sum, l) => sum + l.line_total, 0);
      if (p.total_amount !== lineTotalSum) {
        issues.push(`Purchase ${p.bill_no} total (${p.total_amount}) does not match lines sum (${lineTotalSum})`);
      }
      const expectedPieces = lines.reduce((sum, l) => sum + (l.quantity_base ?? l.quantity), 0);
      const actualPieces = movements
        .filter((m) => m.reference_type === 'purchase' && m.reference_id === p.id)
        .reduce((sum, m) => sum + m.quantity, 0);
      if (actualPieces !== expectedPieces) {
        issues.push(`Purchase ${p.bill_no} stock movements (${actualPieces}) != expected (${expectedPieces})`);
      }
    }

    return { ok: issues.length === 0, issues };
  }

  async softDelete(id: string, user: CurrentUser): Promise<void> {
    assertPermission(user, 'product:delete');
    const now = new Date().toISOString();
    await db.transaction('rw', [db.products, db.sync_queue], async () => {
      const existing = await db.products.get(id);
      if (!existing || existing.deleted_at !== null) return;
      const patch = { deleted_at: now, ...buildUpdateMeta() };
      await db.products.update(id, patch);
      await enqueueSync(
        'products',
        id,
        'delete',
        { ...existing, ...patch } as unknown as Record<string, unknown>,
        user
      );
    });
  }

  async renameProduct(id: string, name: string, user: CurrentUser): Promise<void> {
    assertPermission(user, 'settings:manage');
    const trimmed = name.trim();
    if (!trimmed || trimmed.length > 40) {
      throw new Error('Egg type name must be 1–40 characters.');
    }
    const existing = await db.products
      .filter((p) => p.deleted_at === null && p.id !== id && p.name.toLowerCase() === trimmed.toLowerCase())
      .first();
    if (existing) {
      throw new Error(`Egg type "${trimmed}" already exists.`);
    }
    const prod = await db.products.get(id);
    if (!prod || prod.deleted_at !== null) throw new Error('Product not found.');
    const patch = { name: trimmed, ...buildUpdateMeta() };
    await db.products.update(id, patch);
    await enqueueSync('products', id, 'update', { ...prod, ...patch } as unknown as Record<string, unknown>, user);
  }

  async setProductActive(id: string, isActive: boolean, user: CurrentUser): Promise<void> {
    assertPermission(user, 'settings:manage');
    const prod = await db.products.get(id);
    if (!prod || prod.deleted_at !== null) throw new Error('Product not found.');
    const patch = { is_active: isActive, ...buildUpdateMeta() };
    await db.products.update(id, patch);
    await enqueueSync('products', id, 'update', { ...prod, ...patch } as unknown as Record<string, unknown>, user);
  }
}
