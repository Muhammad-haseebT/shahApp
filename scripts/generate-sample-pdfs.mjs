import { chromium } from 'playwright';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const OUT_DIR = path.resolve('docs/samples');
fs.mkdirSync(OUT_DIR, { recursive: true });

const PORT = 4174;
const BASE_URL = `http://localhost:${PORT}`;

function startServer() {
  return spawn('npm', ['run', 'dev', '--', '--port', String(PORT)], {
    stdio: 'pipe',
    shell: true,
    env: { ...process.env, VITE_BACKEND_MODE: 'local' },
  });
}

async function waitForServer(url, timeoutMs = 20000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const res = await fetch(url);
      if (res.ok) return;
    } catch {
      // retry
    }
    await new Promise((r) => setTimeout(r, 400));
  }
  throw new Error(`Server did not start within ${timeoutMs}ms`);
}

async function main() {
  const server = startServer();
  try {
    await waitForServer(BASE_URL);
    const browser = await chromium.launch();
    const context = await browser.newContext({
      viewport: { width: 390, height: 844 },
      acceptDownloads: true,
    });
    const page = await context.newPage();

    // 1. Login
    await page.goto(`${BASE_URL}/login`);
    await page.getByRole('button', { name: /sign in|login/i }).click();
    await page.getByText('Local mode').waitFor({ timeout: 15000 });

    // 2. Create Urdu Customer
    await page.goto(`${BASE_URL}/customers/new`);
    await page.locator('input').nth(0).fill('محمد علی ٹریڈرز');
    await page.locator('input').nth(1).fill('03001234567');
    await page.getByRole('button', { name: /save/i }).click();
    await page.waitForTimeout(500);

    // 3. Create Supplier
    await page.goto(`${BASE_URL}/suppliers/new`);
    await page.locator('input').nth(0).fill('Al-Madina Poultry Farm');
    await page.locator('input').nth(1).fill('03211234567');
    await page.getByRole('button', { name: /save/i }).click();
    await page.waitForTimeout(500);

    // 4. Create Purchase Bill
    await page.goto(`${BASE_URL}/purchases/new`);
    await page.getByRole('button', { name: 'Save Purchase' }).click();
    await page.waitForTimeout(500);

    // 5. Download Purchase Bill PDF if on detail or navigate to /purchases
    await page.goto(`${BASE_URL}/purchases`);
    const firstPurchase = page.locator('a[href^="/purchases/"]').first();
    if (await firstPurchase.count()) {
      await firstPurchase.click();
      await page.waitForTimeout(400);
      const pdfBtn = page.getByRole('button', { name: /^PDF$/i });
      if (await pdfBtn.count()) {
        const [download] = await Promise.all([
          page.waitForEvent('download'),
          pdfBtn.click(),
        ]);
        await download.saveAs(path.join(OUT_DIR, 'purchase-bill-sample.pdf'));
        await page.screenshot({ path: path.join(OUT_DIR, 'purchase-bill-sample.png'), fullPage: true });
      }
    }

    // 6. Sales & Expense Report
    await page.goto(`${BASE_URL}/reports`);
    await page.waitForTimeout(400);
    await page.screenshot({ path: path.join(OUT_DIR, 'sales-report-preview.png'), fullPage: true });

    // 7. Month-End Summary
    await page.goto(`${BASE_URL}/reports/month-end`);
    await page.waitForTimeout(400);
    await page.screenshot({ path: path.join(OUT_DIR, 'month-end-preview.png'), fullPage: true });

    await browser.close();
    console.log('Sample PDFs & previews generated in docs/samples');
  } finally {
    server.kill();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
