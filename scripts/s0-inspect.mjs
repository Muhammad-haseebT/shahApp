import { createClient } from '@supabase/supabase-js';
import { loadRemoteConfig } from './lib/remoteEnv.mjs';

if (process.env.ALLOW_REMOTE_DB !== 'yes') {
  console.error('Refusing to run without ALLOW_REMOTE_DB=yes');
  process.exit(1);
}

const { supabaseUrl, serviceRoleKey } = loadRemoteConfig();
if (!supabaseUrl || !serviceRoleKey) {
  console.error('Missing supabaseUrl or serviceRoleKey in .env.local / supabase/.env.migrations');
  process.exit(1);
}

const supabase = createClient(supabaseUrl, serviceRoleKey, { auth: { persistSession: false } });
const tables = [
  'businesses',
  'business_members',
  'products',
  'stock_movements',
  'customers',
  'suppliers',
  'sales',
  'sale_items',
  'purchases',
  'purchase_items',
  'estimates',
  'estimate_items',
  'payments',
  'expenses',
  'counters',
  'daily_rates',
  'app_settings',
];

console.log('=== S0 Remote DB Row Counts ===');
for (const t of tables) {
  const { count, error } = await supabase.from(t).select('*', { count: 'exact', head: true });
  console.log(`${t}: ${error ? `ERROR (${error.message})` : count}`);
}

const { data: usersData } = await supabase.auth.admin.listUsers();
console.log(`auth.users count: ${usersData?.users?.length ?? 'unknown'}`);
