/**
 * Dev-only script to wipe remote test data for a single business_id.
 * Uses supabase/.env.migrations (DIRECT_URL) and bypasses RLS.
 * Never touches auth.users, public.businesses, or public.business_members.
 *
 * Usage:
 *   node scripts/reset-remote-test-data.mjs --confirm-business <business-uuid>
 */
import fs from 'node:fs';
import path from 'node:path';
import readline from 'node:readline';
import pg from 'pg';

const { Client } = pg;

// Child-before-parent order so FK constraints are respected
const APP_TABLES = [
  'stock_movements',
  'estimate_items',
  'estimates',
  'purchase_items',
  'purchases',
  'sale_items',
  'sales',
  'payments',
  'expenses',
  'counters',
  'customers',
  'suppliers',
  'products',
  'users',
  'roles',
];

function readDirectUrl() {
  const envPath = path.resolve(process.cwd(), 'supabase/.env.migrations');
  if (!fs.existsSync(envPath)) {
    throw new Error('Missing supabase/.env.migrations');
  }
  const raw = fs.readFileSync(envPath, 'utf8');
  for (const line of raw.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eqIdx = trimmed.indexOf('=');
    if (eqIdx === -1) continue;
    const key = trimmed.slice(0, eqIdx).trim();
    let val = trimmed.slice(eqIdx + 1).trim();
    if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
      val = val.slice(1, -1);
    }
    if (key === 'DIRECT_URL' && val) return val;
  }
  throw new Error('DIRECT_URL not found in supabase/.env.migrations');
}

function getConfirmBusinessArg() {
  const idx = process.argv.indexOf('--confirm-business');
  if (idx === -1 || !process.argv[idx + 1]) {
    throw new Error('Missing required flag: --confirm-business <business-uuid>');
  }
  const bizId = process.argv[idx + 1].trim();
  const uuidRe = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  if (!uuidRe.test(bizId)) {
    throw new Error(`Invalid business UUID: ${bizId}`);
  }
  return bizId;
}

function askConfirmation(promptText) {
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
  return new Promise((resolve) => {
    rl.question(promptText, (answer) => {
      rl.close();
      resolve(answer.trim());
    });
  });
}

async function main() {
  if (process.env.ALLOW_REMOTE_DB !== 'yes') {
    throw new Error('Remote DB access blocked: set ALLOW_REMOTE_DB=yes to run.');
  }
  const businessId = getConfirmBusinessArg();
  const connectionString = readDirectUrl();
  const client = new Client({
    connectionString,
    ssl: { rejectUnauthorized: false },
  });

  await client.connect();
  try {
    const bizCheck = await client.query(
      'SELECT id, name FROM public.businesses WHERE id = $1',
      [businessId]
    );
    if (bizCheck.rows.length === 0) {
      throw new Error(`Business ${businessId} not found in public.businesses.`);
    }
    console.log(`Target business: ${bizCheck.rows[0].name} (${businessId})`);

    const counts = [];
    for (const table of APP_TABLES) {
      const res = await client.query(
        `SELECT COUNT(*)::int AS cnt FROM public.${table} WHERE business_id = $1`,
        [businessId]
      );
      counts.push({ table, rows: res.rows[0].cnt });
    }
    console.table(counts);

    const answer = await askConfirmation('Type "run" to permanently delete these rows: ');
    if (answer !== 'run') {
      console.log('Aborted. No rows were deleted.');
      return;
    }

    await client.query('BEGIN');
    try {
      for (const table of APP_TABLES) {
        const delRes = await client.query(
          `DELETE FROM public.${table} WHERE business_id = $1`,
          [businessId]
        );
        console.log(`Deleted ${delRes.rowCount} rows from ${table}`);
      }
      await client.query('COMMIT');
      console.log('Remote test data reset complete. businesses and business_members untouched.');
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    }
  } finally {
    await client.end();
  }
}

main().catch((err) => {
  console.error(err.message);
  process.exit(1);
});
