import { resetBusinessProfile } from '../lib/businessProfile';
import { isSupabaseConfigured } from '../lib/authSession';
import { DEFAULT_BUSINESS_ID, DEFAULT_USER_ID } from '../lib/constants';
import { DEFAULT_EGGS_PER_TRAY, setEggsPerTray } from '../lib/eggUnits';
import { generateUUID } from '../lib/uuid';
import type {
  CounterRecord,
  ProductRecord,
  RoleRecord,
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
  if (isSupabaseConfigured()) return;
  const existingProducts = await db.products.count();
  if (existingProducts > 0) return;

  const nowIso = new Date().toISOString();

  const ownerRoleId = generateUUID();
  const roles: RoleRecord[] = [
    { id: ownerRoleId, name: 'owner', permissions: ['*'], ...baseMeta(nowIso) },
    { id: generateUUID(), name: 'staff', permissions: ['sale:create', 'stock:adjust'], ...baseMeta(nowIso) },
    { id: generateUUID(), name: 'delivery', permissions: ['sale:create'], ...baseMeta(nowIso) },
  ];

  const users: UserRecord[] = [
    {
      id: DEFAULT_USER_ID,
      name: 'Syed Asghar Ali Kazmi',
      phone_or_email: '03481512963',
      role_id: ownerRoleId,
      business_name: 'Kazmi Eggs Traders',
      business_type: 'Egg Wholesale & Retail',
      ...baseMeta(nowIso),
    },
  ];

  const counters: CounterRecord[] = [
    { id: generateUUID(), key: 'sale', prefix: 'INV-', next_seq: 1, ...baseMeta(nowIso) },
    { id: generateUUID(), key: 'purchase', prefix: 'PU-', next_seq: 1, ...baseMeta(nowIso) },
    { id: generateUUID(), key: 'estimate', prefix: 'EST-', next_seq: 1, ...baseMeta(nowIso) },
  ];

  const products: ProductRecord[] = [
    {
      id: generateUUID(),
      name: 'Full',
      sku: 'EGG-FULL',
      unit: 'pcs',
      default_sale_rate: 850,
      default_purchase_rate: 780,
      reorder_level: 300,
      note: 'Full egg product (stock tracked in pieces)',
      is_active: true,
      ...baseMeta(nowIso),
    },
    {
      id: generateUUID(),
      name: 'Gram',
      sku: 'EGG-GRAM',
      unit: 'pcs',
      default_sale_rate: 800,
      default_purchase_rate: 730,
      reorder_level: 300,
      note: 'Gram egg product (stock tracked in pieces)',
      is_active: true,
      ...baseMeta(nowIso),
    },
  ];

  await db.transaction(
    'rw',
    [db.roles, db.users, db.counters, db.products],
    async () => {
      await db.roles.bulkAdd(roles);
      await db.users.bulkAdd(users);
      await db.counters.bulkAdd(counters);
      await db.products.bulkAdd(products);
    }
  );
}

export async function eraseAllLocalData(): Promise<void> {
  await db.transaction('rw', db.tables, async () => {
    await Promise.all(db.tables.map((t) => t.clear()));
  });
  setEggsPerTray(DEFAULT_EGGS_PER_TRAY);
  resetBusinessProfile();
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
      if (table.name === 'sync_meta') continue;
      const rows = tablesMap[table.name];
      if (Array.isArray(rows) && rows.length > 0) {
        await table.bulkPut(rows as never[]);
      }
    }
  });
}
