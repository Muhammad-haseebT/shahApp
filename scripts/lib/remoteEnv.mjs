import fs from 'node:fs';
import path from 'node:path';

export function loadEnvFile(filePath) {
  if (!fs.existsSync(filePath)) return {};
  const out = {};
  for (const line of fs.readFileSync(filePath, 'utf8').split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Za-z0-9_]+)\s*=\s*(.*)\s*$/);
    if (m) out[m[1]] = m[2].replace(/^['"]|['"]$/g, '');
  }
  return out;
}

export function loadRemoteConfig() {
  const envLocal = loadEnvFile(path.resolve('.env.local'));
  const envMig = loadEnvFile(path.resolve('supabase/.env.migrations'));
  const supabaseUrl =
    process.env.VITE_SUPABASE_URL || envLocal.VITE_SUPABASE_URL || envMig.VITE_SUPABASE_URL || '';
  const anonKey =
    process.env.VITE_SUPABASE_ANON_KEY ||
    envLocal.VITE_SUPABASE_ANON_KEY ||
    envMig.VITE_SUPABASE_ANON_KEY ||
    '';
  const serviceRoleKey =
    process.env.SUPABASE_SERVICE_ROLE_KEY ||
    envMig.SUPABASE_SERVICE_ROLE_KEY ||
    envMig.service_role ||
    '';
  const dbUrl = process.env.DATABASE_URL || envMig.DATABASE_URL || '';
  return { supabaseUrl, anonKey, serviceRoleKey, dbUrl };
}

export function redactSecret(str) {
  if (!str) return '';
  return str.replace(/(postgresql:\/\/[^:]+:)[^@]+(@)/g, '$1***$2');
}
