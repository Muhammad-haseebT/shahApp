# CUTOVER.md (Switching from Local Mode to Production Supabase)

1. **Export Local Backup**: On your current local-mode device, go to **Settings > Export JSON** and save the backup file.
2. **Erase Local Test Data**: If you entered test data, use **Settings > Erase all local data** (type `ERASE`).
3. **First Login on Production URL**: Open your single stable Vercel production URL (`VITE_BACKEND_MODE=supabase`) and sign in with your owner email & password.
4. **Verify**: Run **Compare with server** and **Verify data integrity** in **Settings**.
5. **Enter Real Data**: Only after verification passes, begin entering real business data.
