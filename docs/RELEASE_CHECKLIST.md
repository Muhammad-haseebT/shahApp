# Release Checklist — Money V2 (Local Mode, Single Phone)

Yeh checklist ek single phone par app ko naye version (`money-v2`, `LOCAL` mode) par safely upgrade karne ke liye hai. Har step tarteeb se follow karein.

---

## 1. Deploy se pehle phone par backup lein (Laazmi)

1. Deploy karne se **pehle**, phone par purani app kholein aur **Settings** mein jayein.
2. **Export JSON Backup** button dabayein.
3. File phone ke **Downloads** folder mein save ho jayegi (`khata-backup-...json`).
4. Is backup file ko **phone se bahar bhej dein** — apne aap ko **WhatsApp** karein ya **Google Drive** mein upload karein taake phone kharab/reset hone par bhi data mehfooz rahe.
5. Upgrade se pehle apne zaroori **Customers** aur **Suppliers** ke total balances aur **Sales / Purchases / Payments** ki total ginti likh lein ya screenshot le lein.

---

## 2. Vercel Env aur Deploy (Push se pehle)

1. **Push karne se PEHLE**, Vercel Dashboard -> **Project -> Settings -> Environment Variables** mein **Production** ke liye `VITE_BACKEND_MODE` ko **`local`** set karein.
2. Purane build (`1c08e99d`) par **Redeploy** button **NA dabayein** — naya `money-v2` code push/merge karke hi naya build deploy hone dein.
3. Confirm karein ke Vercel Production branch `master` par hi build karta hai.
4. Phone par app kholein: neeche **"Update available — Reload to get the latest version"** banner aayega. **Reload** dabayein (agar banner na aaye to page 1–2 baar refresh karein).

---

## 3. Upgrade Gate (Backup + Migration) mukammal karein

Reload ke baad **"Backup required before the update"** screen khulegi:

1. **Download backup** button dabayein. Screen par file ka naam dikhega — Downloads folder mein check karein ke file save ho gayi hai.
2. **"I saved the backup file"** checkbox par tick lagayein.
3. **Continue update** button dabayein. App purane bills par `initial_paid` migration aur balance check chalayegi.
   - Agar tab ghalti se band ho jaye to ghabrayein nahi — dobara kholne par yehi gate wapas aayega aur data mehfooz rahega.
4. **"Update complete"** screen par:
   - Agar sab theek ho to **Open app** dabayein.
   - Agar koi error ya warning dikhe to **Download report** dabayein, **"I saved the report, continue anyway"** tick karein, aur **Open app** dabayein.

---

## 4. Upgrade ke baad kya compare karein (Aham Nuqta)

Upgrade ke baad foran purane screenshot/numbers se match karein:

1. **Asli pass criteria — Party Totals aur Ginti:**
   - **Customers** aur **Suppliers** ka total receivable / payable balance bilkul **barabar** hona chahiye (e.g. C1 `4,196,910`).
   - **Sales**, **Purchases**, aur **Payments** ki total ginti wahi honi chahiye (e.g. `11 / 12 / 38`).
2. **Bill-level statuses recompute honge (yeh corruption NAHI, fix hai):**
   - Upgrade ke dauran **11 mein se 10 sales** ke bill-level `paid` / `balance` / `status` badal sakte hain (maslan `INV-0001` se `INV-0008` `unpaid` se `paid` ho jayenge, `INV-0009` ka paid `246,880 -> 308,000` aur balance `0` hoga, aur `INV-0010` ka paid `0 -> 266,215` aur balance `579,035` `partial` hoga).
   - Purane build mein bills aur party header ke darmiyan `327,335` ka farq tha — naya FIFO engine usay theek karta hai. Isliye har bill ko alag se purane screenshot se compare karke pareshan na hon; **party total balance aur total counts** barabar hona hi sahi nishani hai.
3. **Settings -> Data Health** chalayein aur check karein ke koi balance mismatch error nahi aa raha.

---

## 5. Rollback (Purane version par wapas kaise jayein)

> **Zaroori baat:** Purani app upgraded database (IndexedDB) ko **khol sakti hai** (kyunki Dexie version mismatch par fallback karta hai aur table schemas same hain) aur migrated data bhi dikha sakti hai — **lekin isi wajah se Step 2 (Clear site data + Backup import) laazmi hai!** Agar bina clear kiye purani app chalayi to purane logic ke saath naye bills par `initial_paid` missing rahega aur agli upgrade par one-time migration dubara nahi chalegi.
>
> **Data loss warning:** Rollback ke baad sirf backup file ka state wapas aayega — uske baad ke naye bills/payments aur migration ke recomputes khatam ho jayenge.

Rollback ka tested tareeqa:

1. Host par purana build (`1c08e99d`) wapas deploy karein (`VITE_BACKEND_MODE=supabase` ya jo pehle tha).
2. Phone ke browser mein site ki storage **laazmi clear** karein (**Browser Settings -> Site settings -> Clear & reset / Clear site data**).
3. Purani app kholein aur login karein.
4. **Settings** mein jayein aur **Import JSON Backup** dabayein.
5. Step 1 mein liya gaya **purana backup file** select karein (`Backup JSON imported successfully` message aayega).
6. Party totals aur counts dobara check karein.

---

## 6. Rozmarra Istemal aur Security (Local Mode)

- **Sirf ek phone par istemal karein:** Local mode mein data sirf usi phone ke browser mein rehta hai; doosre phone par sync nahi hoga.
- **Phone lock hamesha ON rakhein:** Local mode mein offline login server se password verify nahi karta, isliye phone ka screen lock/PIN ON rakhna zaroori hai.
- **Haftawar (Weekly) JSON backup:** Har hafte **Settings -> Export JSON Backup** karke file phone se bahar (WhatsApp/Google Drive) save karein.
- **Cloud Sync (Supabase) ke liye shart:** Jab bhi future mein Supabase sync (`VITE_BACKEND_MODE=supabase`) on karna ho, us se **pehle** Supabase database par `supabase/migrations/20261210_initial_paid.sql` apply karna **laazmi** hai.

---

## 7. Owner Commands (Deploy ke waqt)

`git log money-v2..origin/master` khaali verify ho chuka hai (fast-forward safe hai). Jab `VITE_BACKEND_MODE=local` Vercel Production par set ho jaye, tab yeh commands chalayein:

```bash
git checkout master
git merge --ff-only money-v2
git push origin master
```
