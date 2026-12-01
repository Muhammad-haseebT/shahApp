# Manual Sync & RLS Test Checklist

## Prerequisites
1. Set `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` in `.env.local`.
2. Create a user in **Supabase Dashboard -> Authentication -> Users**.
3. Copy that user's **UID**, paste it into `supabase/bootstrap.sql`, and run `supabase/bootstrap.sql` in the **Supabase SQL Editor**.
4. Start the app (`npm run dev` or production preview).

---

## 1. Login & Initial Push
1. Open `/login` and sign in with your Supabase email and password.
2. Confirm you land on `/dashboard` and the header cloud badge shows **Synced** (or **Syncing** then **Synced**).
3. Go to **Customers -> Add Customer**, create `"Test Sync Customer"`, and save.
4. Wait 2 seconds (or tap the cloud icon -> **Sync now**).
5. Open **Supabase Dashboard -> Table Editor -> `customers`** and confirm `"Test Sync Customer"` appears with your `business_id`.

## 2. Offline Queue & Reconnect Flush
1. Open Chrome DevTools -> **Network** tab -> set throttling to **Offline**.
2. Create a new **Sale** for `"Test Sync Customer"` and save.
3. Confirm the header cloud badge shows **1 pending** (or **Offline** / **N pending**) and the sale works normally offline.
4. Set DevTools **Network** back to **No throttling** (online).
5. Confirm the pending badge automatically clears to **Synced** within a few seconds, and the new sale + `sale_items` + `stock_movements` appear in Supabase Table Editor.

## 3. Multi-Device Initial Pull (Second Browser)
1. Open a **second browser** (or Incognito window) to the app URL.
2. Log in with the same Supabase email and password.
3. Confirm all existing customers, sales, and stock pull automatically into the second browser without manual export/import.

## 4. Two-Way Sync (~60 s)
1. In the **second browser**, edit `"Test Sync Customer"` (e.g. change phone or notes) and save.
2. Wait up to **60 seconds** (or focus/switch back to the **first browser**).
3. Confirm the edit appears in the first browser without reloading.

## 5. RLS Verification (Anon Key Only — No Login)
Run this check with only your `VITE_SUPABASE_ANON_KEY` (no user JWT):
```bash
curl -s "$VITE_SUPABASE_URL/rest/v1/customers?select=id,name" \
  -H "apikey: $VITE_SUPABASE_ANON_KEY" \
  -H "Authorization: Bearer $VITE_SUPABASE_ANON_KEY"
```
Expected result: `[]` (empty array — RLS blocks unauthenticated reads).
