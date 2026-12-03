import { createClient } from '@supabase/supabase-js';
import fs from 'node:fs';
import path from 'node:path';

if (process.env.ALLOW_REMOTE_DB !== 'yes') {
  console.error('Refusing to run without ALLOW_REMOTE_DB=yes');
  process.exit(1);
}

function loadEnvFile(filePath) {
  if (!fs.existsSync(filePath)) return {};
  const out = {};
  for (const line of fs.readFileSync(filePath, 'utf8').split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Za-z0-9_]+)\s*=\s*(.*)\s*$/);
    if (m) out[m[1]] = m[2].replace(/^['"]|['"]$/g, '');
  }
  return out;
}

const envLocal = loadEnvFile(path.resolve('.env.local'));
const envMig = loadEnvFile(path.resolve('supabase/.env.migrations'));
const url = process.env.VITE_SUPABASE_URL || envLocal.VITE_SUPABASE_URL || envMig.VITE_SUPABASE_URL;
const serviceKey =
  process.env.SUPABASE_SERVICE_ROLE_KEY ||
  envMig.SUPABASE_SERVICE_ROLE_KEY ||
  envMig.service_role;

const [email, newPassword] = process.argv.slice(2);
if (!url || !serviceKey || !email || !newPassword) {
  console.error('Usage: ALLOW_REMOTE_DB=yes node scripts/set-password.mjs <email> <newPassword>');
  process.exit(1);
}

const supabase = createClient(url, serviceKey, { auth: { persistSession: false } });
const { data: list, error: listErr } = await supabase.auth.admin.listUsers();
if (listErr) throw listErr;
const user = list.users.find((u) => u.email?.toLowerCase() === email.toLowerCase());
if (!user) {
  console.error('User not found.');
  process.exit(1);
}
const { error: updErr } = await supabase.auth.admin.updateUserById(user.id, { password: newPassword });
if (updErr) throw updErr;
console.log('Password updated for user id:', user.id);
