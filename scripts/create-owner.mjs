/**
 * One-time owner bootstrap script.
 * Reads DIRECT_URL and service_role from supabase/.env.migrations.
 * Creates the Supabase Auth user (email confirmed) with a strong random password,
 * writes credentials ONLY to supabase/OWNER_LOGIN.txt (gitignored),
 * and creates the Kazmi Eggs Traders business + owner membership.
 * Safe to re-run: refuses if the owner user or membership already exists.
 */
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import pg from 'pg';

const OWNER_EMAIL = 'HASEEBMALIK333111@GMAIL.COM';

function readMigrationsEnv() {
  const envPath = path.resolve(process.cwd(), 'supabase/.env.migrations');
  if (!fs.existsSync(envPath)) throw new Error('Missing supabase/.env.migrations');
  const map = {};
  for (const line of fs.readFileSync(envPath, 'utf8').split(/\r?\n/)) {
    const t = line.trim();
    if (!t || t.startsWith('#')) continue;
    const eq = t.indexOf('=');
    if (eq === -1) continue;
    const k = t.slice(0, eq).trim();
    let v = t.slice(eq + 1).trim();
    if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) {
      v = v.slice(1, -1);
    }
    map[k] = v;
  }
  const directUrl = map.DIRECT_URL;
  const serviceRole = map.SUPABASE_SERVICE_ROLE_KEY || map.service_role;
  if (!directUrl) throw new Error('DIRECT_URL missing in supabase/.env.migrations');
  if (!serviceRole) throw new Error('SUPABASE_SERVICE_ROLE_KEY / service_role missing in supabase/.env.migrations');
  const u = new URL(directUrl);
  const ref = u.username.includes('.') ? u.username.split('.')[1] : u.hostname.split('.')[0];
  return { directUrl, serviceRole, projectUrl: `https://${ref}.supabase.co` };
}

function generateStrongPassword() {
  return crypto.randomBytes(18).toString('base64url') + '!9Aa';
}

async function main() {
  if (process.env.ALLOW_REMOTE_DB !== 'yes') {
    throw new Error('Remote DB access blocked: set ALLOW_REMOTE_DB=yes to run.');
  }
  const { directUrl, serviceRole, projectUrl } = readMigrationsEnv();
  const client = new pg.Client({ connectionString: directUrl, ssl: { rejectUnauthorized: false } });
  await client.connect();

  try {
    const existing = await client.query(
      'SELECT id, email FROM auth.users WHERE lower(email) = lower($1)',
      [OWNER_EMAIL]
    );
    let userId;
    const password = generateStrongPassword();
    if (existing.rows.length > 0) {
      const uid = existing.rows[0].id;
      const mem = await client.query(
        'SELECT business_id, role FROM public.business_members WHERE user_id = $1 AND deleted_at IS NULL',
        [uid]
      );
      if (mem.rows.length > 0) {
        console.log(`Owner already exists (${OWNER_EMAIL}, user_id=${uid}, business_id=${mem.rows[0].business_id}). Refusing to re-run.`);
        return;
      }
      // Auth user exists without a business membership: confirm email, set strong password, and link business
      const updRes = await fetch(`${projectUrl}/auth/v1/admin/users/${uid}`, {
        method: 'PUT',
        headers: {
          apikey: serviceRole,
          Authorization: `Bearer ${serviceRole}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ password, email_confirm: true }),
      });
      if (!updRes.ok) {
        const body = await updRes.text();
        throw new Error(`Admin updateUser failed (${updRes.status}): ${body}`);
      }
      userId = uid;
    } else {
      const res = await fetch(`${projectUrl}/auth/v1/admin/users`, {
        method: 'POST',
        headers: {
          apikey: serviceRole,
          Authorization: `Bearer ${serviceRole}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          email: OWNER_EMAIL,
          password,
          email_confirm: true,
        }),
      });

      if (!res.ok) {
        const body = await res.text();
        throw new Error(`Admin createUser failed (${res.status}): ${body}`);
      }
      const created = await res.json();
      userId = created.id;
      if (!userId) throw new Error('Admin API did not return user id');
    }

    const outPath = path.resolve(process.cwd(), 'supabase/OWNER_LOGIN.txt');
    fs.writeFileSync(
      outPath,
      `Email: ${OWNER_EMAIL}\nPassword: ${password}\nUser ID: ${userId}\n`,
      'utf8'
    );

    const bizId = crypto.randomUUID();
    await client.query('BEGIN');
    try {
      await client.query(
        `INSERT INTO public.businesses (id, name, name_urdu, owner_name, phone_1, phone_2, address)
         VALUES ($1, $2, $3, $4, $5, $6, $7)`,
        [
          bizId,
          'Kazmi Eggs Traders',
          'کاظمی ایگز ٹریڈرز',
          'Syed Asghar Ali Kazmi',
          '03481512963',
          '03005207035',
          'Near Butt Restaurant, Mureed, Main Talagang Road, Chakwal',
        ]
      );
      await client.query(
        `INSERT INTO public.business_members (business_id, user_id, role)
         VALUES ($1, $2, 'owner')`,
        [bizId, userId]
      );
      await client.query('COMMIT');
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    }

    const verify = await client.query(
      `SELECT b.id AS business_id, b.name, bm.user_id, bm.role
       FROM public.businesses b
       JOIN public.business_members bm ON bm.business_id = b.id
       WHERE bm.user_id = $1`,
      [userId]
    );
    console.table(verify.rows);
    console.log('Owner credentials saved to supabase/OWNER_LOGIN.txt');
  } finally {
    await client.end();
  }
}

main().catch((err) => {
  console.error(err.message);
  process.exit(1);
});
