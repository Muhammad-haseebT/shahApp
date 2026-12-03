# DEPLOY_CHECKLIST.md (Local-Mode Static PWA)

## Vercel Deployment
1. Set environment variable `VITE_BACKEND_MODE=local` (or leave default `local`).
2. Build command: `npm run build`
3. Output directory: `dist`
4. Verify `dist/sw.js` and `dist/manifest.webmanifest` are served with HTTPS.

## Installing PWA on Phone
- **Android (Chrome)**: Open the deployed URL -> tap browser menu -> **Install app** / **Add to Home screen**.
- **iOS (Safari)**: Open URL -> Share icon -> **Add to Home Screen**.

## Update Prompt
- When a new build is deployed, the PWA update banner prompts the user to reload for the latest version.
- Always advise users to **Export JSON** before clearing browser site data.
