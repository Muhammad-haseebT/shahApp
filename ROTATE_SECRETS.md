# ROTATE_SECRETS.md

After rotating your Supabase **Database Password** and **Service Role / Secret Key**:

1. **Local files (gitignored, never committed)**:
   - `supabase/.env.migrations`: update `DATABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` (or `service_role`).
   - `.env.local`: only needs `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` (publishable key).
2. **Vercel Environment Variables**:
   - **Production**: `VITE_BACKEND_MODE=supabase`, `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY` (publishable key only — never put the DB password or service role key in Vercel).
   - **Preview / Development**: keep `VITE_BACKEND_MODE=local`.
3. **Verify**: Run `node scripts/secret-scan.mjs` before any push.
