# Android Readiness — Egg Khata App (Capacitor Assessment)

## Summary: Ready to Wrap with Capacitor

The Egg Khata App is structurally ready to be packaged as an Android app using **Capacitor** (`@capacitor/core` + `@capacitor/android`):

- **Mobile-first touch UI:** Built around a `430px` max-width mobile shell (`C01_MobileShell`), `>= 44px` touch targets on buttons, tabs, and icon actions, and numeric/tel `inputMode` hints for mobile keypads.
- **No browser-only coupling in UI:** All persistence and business logic go through the repository interfaces (`src/repositories/interfaces.ts` -> `dexie/*`). Swapping to a native SQLite plugin (e.g., `@capacitor-community/sqlite`) later requires only a new repository implementation.
- **PWA assets ready:** `vite-plugin-pwa` generates `manifest.webmanifest`, service worker (`sw.js`), and offline precaching, which map cleanly to Capacitor's `dist/` webDir.
- **Offline-first outbox:** Every mutation records `sync_status = 'pending'` and writes to `sync_queue`, ready for background sync.

---

## Android WebView Risks & Mitigations Needed Before Play Store Release

1. **IndexedDB Storage Eviction:**
   - *Risk:* Android WebView can evict IndexedDB data under low device storage even if `navigator.storage.persist()` is requested.
   - *Mitigation:* Add `@capacitor-community/sqlite` (native SQLite repository implementation) or periodic automated cloud/file backups before production launch.

2. **File Download & Share Sheet (`S41` Export JSON, `S12`/`S15`/`S36` PDF & Share):**
   - *Risk:* `<a download>` blob links and `navigator.share()` behave inconsistently or silently fail inside Android WebView.
   - *Mitigation:* Replace blob downloads with `@capacitor/filesystem` + `@capacitor/share` when running natively (`Capacitor.isNativePlatform()`).

3. **Android Hardware Back Button:**
   - *Risk:* Pressing the Android hardware back button can exit the app instead of navigating back or closing an open modal (`S43`–`S49`, `C13_PickerModal`).
   - *Mitigation:* Register a `@capacitor/app` `backButton` listener that closes open modals first, navigates back in React Router history, and only exits on root screens (`/dashboard` or `/login`).

4. **Safe-Area Insets (Status Bar, Notch, Gesture Nav Bar):**
   - *Risk:* Fixed bottom navigation (`C02_BottomNav`) and top headers (`C03_Header`) can overlap Android system bars on edge-to-edge displays.
   - *Mitigation:* Add `viewport-fit=cover` in `index.html` and apply `env(safe-area-inset-top)` / `env(safe-area-inset-bottom)` padding to `C01_MobileShell` and `C02_BottomNav`, or configure `@capacitor/status-bar`.
