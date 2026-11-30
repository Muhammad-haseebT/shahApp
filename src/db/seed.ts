import { DEFAULT_BUSINESS_ID, DEFAULT_USER_ID } from '../lib/constants';
import { addDaysISODate, getTodayISODate } from '../lib/formatters';
import { generateUUID } from '../lib/uuid';
import type {
  CounterRecord,
  CustomerRecord,
  ExpenseRecord,
  PaymentRecord,
  ProductRecord,
  PurchaseItemRecord,
  PurchaseRecord,
  RoleRecord,
  SaleItemRecord,
  SaleRecord,
  StockMovementRecord,
  SupplierRecord,
  UserRecord,
} from '../types/models';
import { db } from './database';

function baseMeta(timestamp: string) {
  return {
    business_id: DEFAULT_BUSINESS_ID,
    created_by: DEFAULT_USER_ID,
    created_at: timestamp,
    updated_at: timestamp,
    deleted_at: null,
    sync_status: 'pending' as const,
  };
}

export async function seedDatabaseIfEmpty(): Promise<void> {
  const existingProducts = await db.products.count();
  if (existingProducts > 0) return;

  const today = getTodayISODate();
  const yesterday = addDaysISODate(today, -1);
  const twoDaysAgo = addDaysISODate(today, -2);
  const fourDaysAgo = addDaysISODate(today, -4);
  const tenDaysAgo = addDaysISODate(today, -10);
  const nowIso = new Date().toISOString();

  // Roles & Local Owner User
  const ownerRoleId = generateUUID();
  const roles: RoleRecord[] = [
    { id: ownerRoleId, name: 'owner', permissions: ['*'], ...baseMeta(nowIso) },
    { id: generateUUID(), name: 'staff', permissions: ['sale:create', 'stock:adjust'], ...baseMeta(nowIso) },
    { id: generateUUID(), name: 'delivery', permissions: ['sale:create'], ...baseMeta(nowIso) },
  ];

  const users: UserRecord[] = [
    {
      id: DEFAULT_USER_ID,
      name: 'Owner',
      phone_or_email: '0300-0000000',
      role_id: ownerRoleId,
      business_name: 'Owner',
      business_type: 'Egg Wholesale & Retail',
      ...baseMeta(nowIso),
    },
  ];

  // Counters
  const counters: CounterRecord[] = [
    { id: generateUUID(), key: 'sale', prefix: 'SL-', next_seq: 1043, ...baseMeta(nowIso) },
    { id: generateUUID(), key: 'purchase', prefix: 'PU-', next_seq: 319, ...baseMeta(nowIso) },
  ];

  // Egg Products
  const pFarmId = generateUUID();
  const pDesiId = generateUUID();
  const pJumboId = generateUUID();
  const pBrownId = generateUUID();
  const pBGradeId = generateUUID();

  const products: ProductRecord[] = [
    {
      id: pFarmId,
      name: 'Farm White Eggs (Tray - 30)',
      sku: 'EGG-FRM-30',
      unit: 'tray',
      default_sale_rate: 850,
      default_purchase_rate: 780,
      reorder_level: 50,
      note: 'Standard 30-egg paper tray',
      ...baseMeta(nowIso),
    },
    {
      id: pDesiId,
      name: 'Desi Eggs (Dozen - 12)',
      sku: 'EGG-DSI-12',
      unit: 'dozen',
      default_sale_rate: 480,
      default_purchase_rate: 420,
      reorder_level: 40,
      note: 'Free-range desi eggs',
      ...baseMeta(nowIso),
    },
    {
      id: pJumboId,
      name: 'Jumbo White Eggs (Crate - 360)',
      sku: 'EGG-JMB-360',
      unit: 'crate',
      default_sale_rate: 9800,
      default_purchase_rate: 9100,
      reorder_level: 15,
      note: '12 trays per crate',
      ...baseMeta(nowIso),
    },
    {
      id: pBrownId,
      name: 'Brown Organic Eggs (Tray - 30)',
      sku: 'EGG-BRN-30',
      unit: 'tray',
      default_sale_rate: 1050,
      default_purchase_rate: 950,
      reorder_level: 25,
      note: 'Organic brown shell eggs',
      ...baseMeta(nowIso),
    },
    {
      id: pBGradeId,
      name: 'B-Grade / Cracked Eggs (Tray)',
      sku: 'EGG-BGR-30',
      unit: 'tray',
      default_sale_rate: 550,
      default_purchase_rate: 480,
      reorder_level: 20,
      note: 'Bakery & commercial use',
      ...baseMeta(nowIso),
    },
  ];

  // Customers
  const cAhmedId = generateUUID();
  const cBilalId = generateUUID();
  const cSanaId = generateUUID();

  const customers: CustomerRecord[] = [
    {
      id: cAhmedId,
      name: 'Ahmed Traders',
      phone: '0300-1234567',
      address: 'Main Bazaar, Lahore',
      opening_balance: 16000,
      notes: 'Regular retail customer',
      status: 'active',
      ...baseMeta(nowIso),
    },
    {
      id: cBilalId,
      name: 'Bilal Store',
      phone: '0301-7654321',
      address: 'Model Town Link Road, Lahore',
      opening_balance: 9800,
      notes: 'Morning tray delivery',
      status: 'active',
      ...baseMeta(nowIso),
    },
    {
      id: cSanaId,
      name: 'Sana Mart',
      phone: '0302-4567890',
      address: 'Johar Town Block G, Lahore',
      opening_balance: 14200,
      notes: '7-day credit terms',
      status: 'active',
      ...baseMeta(nowIso),
    },
  ];

  // Suppliers
  const sCityId = generateUUID();
  const sMadinaId = generateUUID();

  const suppliers: SupplierRecord[] = [
    {
      id: sCityId,
      name: 'City Wholesale Poultry',
      phone: '0304-1112233',
      address: 'Wholesale Egg Market, Lahore',
      opening_balance: 11500,
      notes: 'Primary farm white & jumbo supplier',
      status: 'active',
      ...baseMeta(nowIso),
    },
    {
      id: sMadinaId,
      name: 'Al-Madina Egg Farms',
      phone: '0305-4445566',
      address: 'Raiwind Road Farm #4',
      opening_balance: 10000,
      notes: 'Desi & brown organic eggs',
      status: 'active',
      ...baseMeta(nowIso),
    },
  ];

  // Sales (4 bills, due_date set so SL-1040 is overdue when computed!)
  const s1042Id = generateUUID();
  const s1041Id = generateUUID();
  const s1040Id = generateUUID();
  const s1039Id = generateUUID();

  const sales: SaleRecord[] = [
    {
      id: s1042Id,
      bill_no: 'SL-1042',
      customer_id: cAhmedId,
      customer_name: 'Ahmed Traders',
      bill_date: today,
      due_date: addDaysISODate(today, 7),
      total_amount: 42500,
      paid_amount: 30000,
      balance_amount: 12500,
      status: 'partial',
      notes: 'Morning egg delivery',
      ...baseMeta(nowIso),
    },
    {
      id: s1041Id,
      bill_no: 'SL-1041',
      customer_id: cBilalId,
      customer_name: 'Bilal Store',
      bill_date: yesterday,
      due_date: addDaysISODate(yesterday, 7),
      total_amount: 18200,
      paid_amount: 10000,
      balance_amount: 8200,
      status: 'partial',
      notes: '',
      ...baseMeta(new Date(Date.now() - 86400000).toISOString()),
    },
    {
      id: s1040Id,
      bill_no: 'SL-1040',
      customer_id: cSanaId,
      customer_name: 'Sana Mart',
      bill_date: tenDaysAgo,
      due_date: twoDaysAgo, // past due -> computed as 'overdue'
      total_amount: 25300,
      paid_amount: 0,
      balance_amount: 25300,
      status: 'unpaid',
      notes: 'Overdue invoice follow-up',
      ...baseMeta(new Date(Date.now() - 2 * 86400000).toISOString()),
    },
    {
      id: s1039Id,
      bill_no: 'SL-1039',
      customer_id: cAhmedId,
      customer_name: 'Ahmed Traders',
      bill_date: fourDaysAgo,
      due_date: fourDaysAgo,
      total_amount: 12800,
      paid_amount: 12800,
      balance_amount: 0,
      status: 'paid',
      notes: 'Cash counter sale',
      ...baseMeta(new Date(Date.now() - 4 * 86400000).toISOString()),
    },
  ];

  const saleItems: SaleItemRecord[] = [
    {
      id: generateUUID(),
      sale_id: s1042Id,
      product_id: pFarmId,
      product_name: 'Farm White Eggs (Tray - 30)',
      unit: 'tray',
      quantity: 30,
      rate: 850,
      line_total: 25500,
      ...baseMeta(nowIso),
    },
    {
      id: generateUUID(),
      sale_id: s1042Id,
      product_id: pFarmId,
      product_name: 'Farm White Eggs (Tray - 30)',
      unit: 'tray',
      quantity: 20,
      rate: 850,
      line_total: 17000,
      ...baseMeta(nowIso),
    },
    {
      id: generateUUID(),
      sale_id: s1041Id,
      product_id: pDesiId,
      product_name: 'Desi Eggs (Dozen - 12)',
      unit: 'dozen',
      quantity: 38,
      rate: 479,
      line_total: 18200,
      ...baseMeta(nowIso),
    },
    {
      id: generateUUID(),
      sale_id: s1040Id,
      product_id: pJumboId,
      product_name: 'Jumbo White Eggs (Crate - 360)',
      unit: 'crate',
      quantity: 2,
      rate: 9800,
      line_total: 19600,
      ...baseMeta(nowIso),
    },
    {
      id: generateUUID(),
      sale_id: s1040Id,
      product_id: pBGradeId,
      product_name: 'B-Grade / Cracked Eggs (Tray)',
      unit: 'tray',
      quantity: 10,
      rate: 570,
      line_total: 5700,
      ...baseMeta(nowIso),
    },
    {
      id: generateUUID(),
      sale_id: s1039Id,
      product_id: pBrownId,
      product_name: 'Brown Organic Eggs (Tray - 30)',
      unit: 'tray',
      quantity: 12,
      rate: 1067,
      line_total: 12800,
      ...baseMeta(nowIso),
    },
  ];

  // Purchases (4 bills)
  const p318Id = generateUUID();
  const p317Id = generateUUID();
  const p316Id = generateUUID();

  const purchases: PurchaseRecord[] = [
    {
      id: p318Id,
      bill_no: 'PU-318',
      supplier_id: sCityId,
      supplier_name: 'City Wholesale Poultry',
      bill_date: today,
      total_amount: 18200,
      paid_amount: 18200,
      balance_amount: 0,
      status: 'paid',
      notes: 'Fresh morning lot',
      ...baseMeta(nowIso),
    },
    {
      id: p317Id,
      bill_no: 'PU-317',
      supplier_id: sMadinaId,
      supplier_name: 'Al-Madina Egg Farms',
      bill_date: twoDaysAgo,
      total_amount: 12400,
      paid_amount: 8400,
      balance_amount: 4000,
      status: 'partial',
      notes: '',
      ...baseMeta(new Date(Date.now() - 2 * 86400000).toISOString()),
    },
    {
      id: p316Id,
      bill_no: 'PU-316',
      supplier_id: sCityId,
      supplier_name: 'City Wholesale Poultry',
      bill_date: fourDaysAgo,
      total_amount: 24600,
      paid_amount: 18600,
      balance_amount: 6000,
      status: 'partial',
      notes: '',
      ...baseMeta(new Date(Date.now() - 4 * 86400000).toISOString()),
    },
  ];

  const purchaseItems: PurchaseItemRecord[] = [
    {
      id: generateUUID(),
      purchase_id: p318Id,
      product_id: pFarmId,
      product_name: 'Farm White Eggs (Tray - 30)',
      unit: 'tray',
      quantity: 23,
      rate: 791,
      line_total: 18200,
      ...baseMeta(nowIso),
    },
    {
      id: generateUUID(),
      purchase_id: p317Id,
      product_id: pDesiId,
      product_name: 'Desi Eggs (Dozen - 12)',
      unit: 'dozen',
      quantity: 30,
      rate: 413,
      line_total: 12400,
      ...baseMeta(nowIso),
    },
    {
      id: generateUUID(),
      purchase_id: p316Id,
      product_id: pJumboId,
      product_name: 'Jumbo White Eggs (Crate - 360)',
      unit: 'crate',
      quantity: 3,
      rate: 8200,
      line_total: 24600,
      ...baseMeta(nowIso),
    },
  ];

  // Stock Movements (SIGNED DELTA: in = +, out = -, adjust = +/-)
  const stockMovements: StockMovementRecord[] = [
    // Farm White Eggs: +65 +23 -50 = 38 trays (Low Stock, reorder 50)
    {
      id: generateUUID(),
      product_id: pFarmId,
      type: 'in',
      quantity: 65,
      reason: 'opening',
      reference_id: null,
      reference_type: 'manual',
      party_name: 'Opening Stock',
      movement_date: tenDaysAgo,
      note: 'Initial tray count',
      ...baseMeta(nowIso),
    },
    {
      id: generateUUID(),
      product_id: pFarmId,
      type: 'in',
      quantity: 23,
      reason: 'purchase',
      reference_id: p318Id,
      reference_type: 'purchase',
      party_name: 'Purchase - City Wholesale Poultry',
      movement_date: today,
      note: 'PU-318',
      ...baseMeta(nowIso),
    },
    {
      id: generateUUID(),
      product_id: pFarmId,
      type: 'out',
      quantity: -50,
      reason: 'sale',
      reference_id: s1042Id,
      reference_type: 'sale',
      party_name: 'Sale - Ahmed Traders',
      movement_date: today,
      note: 'SL-1042',
      ...baseMeta(nowIso),
    },
    // Desi Eggs: +132 +30 -38 = 124 dozen
    {
      id: generateUUID(),
      product_id: pDesiId,
      type: 'in',
      quantity: 132,
      reason: 'opening',
      reference_id: null,
      reference_type: 'manual',
      party_name: 'Opening Stock',
      movement_date: tenDaysAgo,
      note: 'Initial desi lot',
      ...baseMeta(nowIso),
    },
    {
      id: generateUUID(),
      product_id: pDesiId,
      type: 'in',
      quantity: 30,
      reason: 'purchase',
      reference_id: p317Id,
      reference_type: 'purchase',
      party_name: 'Purchase - Al-Madina Egg Farms',
      movement_date: twoDaysAgo,
      note: 'PU-317',
      ...baseMeta(nowIso),
    },
    {
      id: generateUUID(),
      product_id: pDesiId,
      type: 'out',
      quantity: -38,
      reason: 'sale',
      reference_id: s1041Id,
      reference_type: 'sale',
      party_name: 'Sale - Bilal Store',
      movement_date: yesterday,
      note: 'SL-1041',
      ...baseMeta(nowIso),
    },
    // Jumbo White Eggs: +8 +3 -2 = 9 crates (Low Stock, reorder 15)
    {
      id: generateUUID(),
      product_id: pJumboId,
      type: 'in',
      quantity: 8,
      reason: 'opening',
      reference_id: null,
      reference_type: 'manual',
      party_name: 'Opening Stock',
      movement_date: tenDaysAgo,
      note: 'Initial crates',
      ...baseMeta(nowIso),
    },
    {
      id: generateUUID(),
      product_id: pJumboId,
      type: 'in',
      quantity: 3,
      reason: 'purchase',
      reference_id: p316Id,
      reference_type: 'purchase',
      party_name: 'Purchase - City Wholesale Poultry',
      movement_date: fourDaysAgo,
      note: 'PU-316',
      ...baseMeta(nowIso),
    },
    {
      id: generateUUID(),
      product_id: pJumboId,
      type: 'out',
      quantity: -2,
      reason: 'sale',
      reference_id: s1040Id,
      reference_type: 'sale',
      party_name: 'Sale - Sana Mart',
      movement_date: tenDaysAgo,
      note: 'SL-1040',
      ...baseMeta(nowIso),
    },
    // Brown Organic Eggs: +60 -12 = 48 trays
    {
      id: generateUUID(),
      product_id: pBrownId,
      type: 'in',
      quantity: 60,
      reason: 'opening',
      reference_id: null,
      reference_type: 'manual',
      party_name: 'Opening Stock',
      movement_date: tenDaysAgo,
      note: 'Initial brown trays',
      ...baseMeta(nowIso),
    },
    {
      id: generateUUID(),
      product_id: pBrownId,
      type: 'out',
      quantity: -12,
      reason: 'sale',
      reference_id: s1039Id,
      reference_type: 'sale',
      party_name: 'Sale - Ahmed Traders',
      movement_date: fourDaysAgo,
      note: 'SL-1039',
      ...baseMeta(nowIso),
    },
    // B-Grade Eggs: +40 -10 = 30 trays
    {
      id: generateUUID(),
      product_id: pBGradeId,
      type: 'in',
      quantity: 40,
      reason: 'opening',
      reference_id: null,
      reference_type: 'manual',
      party_name: 'Opening Stock',
      movement_date: tenDaysAgo,
      note: 'Initial B-grade trays',
      ...baseMeta(nowIso),
    },
    {
      id: generateUUID(),
      product_id: pBGradeId,
      type: 'out',
      quantity: -10,
      reason: 'sale',
      reference_id: s1040Id,
      reference_type: 'sale',
      party_name: 'Sale - Sana Mart',
      movement_date: tenDaysAgo,
      note: 'SL-1040',
      ...baseMeta(nowIso),
    },
  ];

  // Payments (standalone payments against opening/overall balance)
  const payments: PaymentRecord[] = [];

  // Expenses (5 records)
  const expenses: ExpenseRecord[] = [
    {
      id: generateUUID(),
      category: 'Rent',
      amount: 12000,
      expense_date: today,
      note: 'Monthly shop rent',
      ...baseMeta(nowIso),
    },
    {
      id: generateUUID(),
      category: 'Food',
      amount: 2350,
      expense_date: yesterday,
      note: 'Staff lunch',
      ...baseMeta(nowIso),
    },
    {
      id: generateUUID(),
      category: 'Labour',
      amount: 5400,
      expense_date: twoDaysAgo,
      note: 'Crate loading & unloading',
      ...baseMeta(nowIso),
    },
    {
      id: generateUUID(),
      category: 'Transport',
      amount: 1250,
      expense_date: fourDaysAgo,
      note: 'Rickshaw egg delivery',
      ...baseMeta(nowIso),
    },
    {
      id: generateUUID(),
      category: 'Packaging',
      amount: 1900,
      expense_date: tenDaysAgo,
      note: 'Empty paper trays bundle',
      ...baseMeta(nowIso),
    },
  ];

  await db.transaction(
    'rw',
    [
      db.roles,
      db.users,
      db.counters,
      db.products,
      db.customers,
      db.suppliers,
      db.sales,
      db.sale_items,
      db.purchases,
      db.purchase_items,
      db.stock_movements,
      db.payments,
      db.expenses,
    ],
    async () => {
      await db.roles.bulkAdd(roles);
      await db.users.bulkAdd(users);
      await db.counters.bulkAdd(counters);
      await db.products.bulkAdd(products);
      await db.customers.bulkAdd(customers);
      await db.suppliers.bulkAdd(suppliers);
      await db.sales.bulkAdd(sales);
      await db.sale_items.bulkAdd(saleItems);
      await db.purchases.bulkAdd(purchases);
      await db.purchase_items.bulkAdd(purchaseItems);
      await db.stock_movements.bulkAdd(stockMovements);
      if (payments.length > 0) await db.payments.bulkAdd(payments);
      await db.expenses.bulkAdd(expenses);
    }
  );
}

export async function resetDemoData(): Promise<void> {
  await db.transaction(
    'rw',
    [
      db.roles,
      db.users,
      db.counters,
      db.products,
      db.customers,
      db.suppliers,
      db.sales,
      db.sale_items,
      db.purchases,
      db.purchase_items,
      db.stock_movements,
      db.payments,
      db.expenses,
      db.sync_queue,
    ],
    async () => {
      await Promise.all(db.tables.map((t) => t.clear()));
    }
  );
  await seedDatabaseIfEmpty();
}

export async function exportDatabaseJSON(): Promise<string> {
  const payload: Record<string, unknown[]> = {};
  for (const table of db.tables) {
    payload[table.name] = await table.toArray();
  }
  return JSON.stringify(
    {
      exported_at: new Date().toISOString(),
      version: 1,
      tables: payload,
    },
    null,
    2
  );
}

export async function importDatabaseJSON(rawJson: string): Promise<void> {
  const parsed = JSON.parse(rawJson) as {
    version?: number;
    tables?: Record<string, unknown[]>;
  };
  if (!parsed || typeof parsed !== 'object' || !parsed.tables) {
    throw new Error('Invalid backup JSON format: missing "tables" object.');
  }
  const tablesMap = parsed.tables;

  await db.transaction('rw', db.tables, async () => {
    for (const table of db.tables) {
      await table.clear();
      const rows = tablesMap[table.name];
      if (Array.isArray(rows) && rows.length > 0) {
        await table.bulkPut(rows as never[]);
      }
    }
  });
}
