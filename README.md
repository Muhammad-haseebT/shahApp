# Egg Business Khata

Offline-first egg wholesale khata (ledger, sales, purchases, estimates, stock, expenses, and PDF reports) built with React, TypeScript, Tailwind CSS, Dexie (IndexedDB), and Vite PWA.

## Local Mode

By default (`VITE_BACKEND_MODE=local`), the app runs 100% locally in the browser using IndexedDB (`Dexie`). No Supabase account or network connection is required.

Copy `.env.example` to `.env` if you want to customize environment variables.

## Commands

- **Install dependencies**: `npm install`
- **Run dev server**: `npm run dev`
- **Typecheck**: `npm run typecheck`
- **Unit & component tests (Vitest)**: `npx vitest run src`
- **Production build**: `npm run build`
- **Preview production build**: `npm run preview`
- **E2E tests (Playwright)**: `npm run test:e2e`

## Backup & Restore

In local mode, all data lives in your browser's IndexedDB. Use **Settings -> Backup & Restore** to export a JSON backup regularly (recommended after every month-end or weekly) and to restore from a backup file if needed.
