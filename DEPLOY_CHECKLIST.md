# DEPLOY_CHECKLIST.md (GitHub, Vercel & Supabase)

## 1. Private GitHub Repository
1. Create a **private** repository on GitHub (do not initialize with README).
2. Add remote and push: `git remote add origin <repo-url> && git push -u origin master`.

## 2. Vercel Deployment
1. Import the private GitHub repo into Vercel (auto-deploys on push).
2. **Node version**: `20` (pinned in `.nvmrc`).
3. **Build command**: `npm run build`, **Output directory**: `dist`.
4. **SPA Rewrite & Cache Headers**: Configured in `vercel.json` (`/index.html` rewrite; `no-cache` on `sw.js` and `index.html`; `immutable` on `/assets/*`).
5. **Environment Variables**:

| Environment | `VITE_BACKEND_MODE` | `VITE_SUPABASE_URL` | `VITE_SUPABASE_ANON_KEY` |
| --- | --- | --- | --- |
| **Production** | `local` *(single-phone local release; set to `supabase` only after applying `supabase/migrations/20261210_initial_paid.sql`)* | *(unset in local mode)* | *(unset in local mode)* |
| **Preview** | `local` | *(unset)* | *(unset)* |
| **Development** | `local` | *(unset)* | *(unset)* |

## 3. Supabase Auth URL Configuration
1. In Supabase Dashboard -> **Authentication > URL Configuration**:
   - **Site URL**: Your single stable Vercel production URL.
   - **Redirect URLs**: `<production-url>/reset-password` and `http://localhost:5173/reset-password` (for local dev).
2. **Email Rate Limit Note**: Built-in Supabase email is heavily rate-limited; use `ALLOW_REMOTE_DB=yes node scripts/set-password.mjs` as fallback for owner password resets.

## 4. Installing PWA & Backups
- **One Stable Production URL**: Preview URLs and `localhost` have separate IndexedDB storage.
- **iOS Safari**: Home-screen PWA storage is isolated from Safari tabs *(unverified on physical iOS hardware)*.
- Always **Export JSON** before every update.
