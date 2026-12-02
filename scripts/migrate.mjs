import fs from 'node:fs';
import path from 'node:path';
import pg from 'pg';

const { Client } = pg;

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

async function main() {
  if (process.env.ALLOW_REMOTE_DB !== 'yes') {
    throw new Error('Remote DB access blocked: set ALLOW_REMOTE_DB=yes to run.');
  }
  const verifyOnly = process.argv.includes('--verify');
  const connectionString = readDirectUrl();
  const client = new Client({
    connectionString,
    ssl: { rejectUnauthorized: false },
  });

  await client.connect();
  try {
    if (!verifyOnly) {
      await client.query(`
        CREATE TABLE IF NOT EXISTS public._schema_migrations (
          filename text PRIMARY KEY,
          applied_at timestamptz NOT NULL DEFAULT now()
        );
      `);

      const migrationsDir = path.resolve(process.cwd(), 'supabase/migrations');
      const files = fs
        .readdirSync(migrationsDir)
        .filter((f) => f.endsWith('.sql'))
        .sort();

      const appliedRes = await client.query('SELECT filename FROM public._schema_migrations');
      const applied = new Set(appliedRes.rows.map((r) => r.filename));

      for (const file of files) {
        if (applied.has(file)) {
          console.log(`SKIP (already applied): ${file}`);
          continue;
        }
        const sql = fs.readFileSync(path.join(migrationsDir, file), 'utf8');
        await client.query('BEGIN');
        try {
          await client.query(sql);
          await client.query('INSERT INTO public._schema_migrations (filename) VALUES ($1)', [file]);
          await client.query('COMMIT');
          console.log(`APPLIED: ${file}`);
        } catch (err) {
          await client.query('ROLLBACK');
          throw new Error(`Migration failed on ${file}: ${err.message}`);
        }
      }
    }

    // Verification queries: tables exist, RLS enabled, policy count per table
    const verifyRes = await client.query(`
      SELECT
        c.relname AS table_name,
        c.relrowsecurity AS rls_enabled,
        COUNT(p.policyname)::int AS policy_count
      FROM pg_class c
      JOIN pg_namespace n ON n.oid = c.relnamespace
      LEFT JOIN pg_policies p ON p.schemaname = n.nspname AND p.tablename = c.relname
      WHERE n.nspname = 'public'
        AND c.relkind = 'r'
        AND c.relname <> '_schema_migrations'
      GROUP BY c.relname, c.relrowsecurity
      ORDER BY c.relname;
    `);
    console.table(verifyRes.rows);
  } finally {
    await client.end();
  }
}

main().catch((err) => {
  console.error(err.message);
  process.exit(1);
});
