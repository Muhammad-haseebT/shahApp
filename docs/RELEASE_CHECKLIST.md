# Release Checklist — Money V2 (Local Mode)

Yeh checklist phone par app ko naye version (`money-v2`) par safely upgrade karne ke liye hai. Har step tarteeb se follow karein.

---

## 1. Upgrade se pehle phone par backup lein

1. Purani app kholein aur **Settings** mein jayein.
2. **Export JSON Backup** button dabayein.
3. File phone ke **Downloads** folder mein save ho jayegi (`khata-backup-...json`).
4. Is backup file ko **apne aap ko WhatsApp** karein ya **Google Drive** mein upload karein taake agar phone/browser reset karna pare to data mehfooz rahe.
5. Upgrade se pehle apne zaroori **Customers** aur **Suppliers** ke total balances aur bills ki ginti (e.g. kitne sales/purchases/payments hain) ek jagah likh lein ya screenshot le lein.

---

## 2. Deploy aur Phone par Update load karein

1. Naya `money-v2` build (`VITE_BACKEND_MODE=local`) host par deploy karein.
2. Phone par app kholein (ya pehle se khuli ho to refresh karein).
3. Neeche **"Update available — Reload to get the latest version"** banner aayega. **Reload** button dabayein.
4. Agar banner na aaye to browser ka page 1–2 baar refresh karein (ya tab band karke dobara kholein).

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

## 4. Upgrade ke baad kya compare karein

Upgrade ke baad foran yeh cheezein purane screenshot/numbers se match karein:

1. **Customers** aur **Suppliers** list: har party ka total receivable / payable balance bilkul barabar hona chahiye.
2. Kisi bade customer ki profile khol kar check karein:
   - Opening balance sahi hai
   - Purane paid bills `Paid` dikh rahe hain
   - Partial aur Unpaid bills ka `Paid` aur `Balance` sahi hai
3. **Sales**, **Purchases**, aur **Payments** ki total ginti wahi honi chahiye.
4. **Settings -> Data Health** (check) chalayein aur dekhein ke koi balance mismatch error nahi aa raha.

---

## 5. Rollback (Purane version par wapas kaise jayein)

> **Zaroori baat:** Purani app upgraded database (IndexedDB) ko **seedha nahi khol sakti** kyunki database schema version badh chuka hota hai. Agar rollback karna pare to **Step 1 wala purana JSON backup** istemal hoga.

Rollback ka tested tareeqa:

1. Host par purana build (`1c08e99d`) wapas deploy karein.
2. Phone ke browser mein site ki storage clear karein (**Browser Settings -> Site settings -> Clear & reset / Clear site data** ya naya Incognito/browser profile kholein).
3. Purani app kholein aur **Local mode** mein login karein.
4. **Settings** mein jayein aur **Import JSON Backup** dabayein.
5. Step 1 mein liya gaya **purana backup file** select karein (`Backup JSON imported successfully` message aayega).
6. Customers aur Suppliers ke balances dobara check karein.

---

## 6. Cloud Sync (Supabase) ke liye zaroori shart

- Yeh release **LOCAL mode** ke liye hai.
- Jab bhi future mein Supabase sync (`VITE_BACKEND_MODE=supabase`) on karna ho, us se **pehle** Supabase database par `supabase/migrations/20261210_initial_paid.sql` migration apply karna **laazmi** hai. Bina is migration ke sync on na karein.
