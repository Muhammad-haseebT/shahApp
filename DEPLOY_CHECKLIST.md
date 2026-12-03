# DEPLOY_CHECKLIST.md (Local-Mode Static PWA)

## Vercel Deployment
1. Set environment variable `VITE_BACKEND_MODE=local` (or leave default `local`).
2. Build command: `npm run build`, Output directory: `dist`.
3. **SPA Rewrite (`vercel.json`)**: `vercel.json` is currently **NOT PRESENT** — add a `vercel.json` rewriting all routes to `/index.html` and test a deep-link refresh (e.g. `/sales/new`).
4. **Cache Headers**: Ensure `sw.js` and `index.html` have `Cache-Control: no-cache, no-store, must-revalidate` so updates propagate immediately.
5. **One Stable Production URL**: Always use ONE stable production URL. Preview URLs, `localhost`, and other origins have separate IndexedDB storage.
6. **One-Device Rule**: Data lives only in this browser until remote sync is enabled — use one device.
7. **Private Git Remote**: Keep the repository on a private git remote.

## Installing PWA on Phone
- **Android (Chrome)**: Open the deployed URL -> menu -> **Install app** / **Add to Home screen**.
- **iOS (Safari)**: Open URL -> Share -> **Add to Home Screen**. *(Note: iOS home-screen PWA storage is isolated from Safari tabs; this is unverified on physical iOS hardware.)*

## Update Prompt & Backups
- Always **Export JSON** before every app update or clearing browser site data.
