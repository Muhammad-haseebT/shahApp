import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright-core';

const OUT_DIR = path.resolve(process.cwd(), 'docs/samples');
fs.mkdirSync(OUT_DIR, { recursive: true });

function startVite() {
  return new Promise((resolve, reject) => {
    const proc = spawn('npx', ['vite', '--port', '4180', '--strictPort'], {
      cwd: process.cwd(),
      shell: true,
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    const timer = setTimeout(() => reject(new Error('Vite startup timeout')), 30000);
    proc.stdout.on('data', (chunk) => {
      const txt = chunk.toString();
      if (txt.includes('4180')) {
        clearTimeout(timer);
        resolve(proc);
      }
    });
    proc.stderr.on('data', (chunk) => {
      const txt = chunk.toString();
      if (txt.includes('Error')) {
        // still wait unless it exits
      }
    });
  });
}

async function main() {
  const viteProc = await startVite();
  const browser = await chromium.launch({
    headless: true,
    executablePath: 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  });

  try {
    const context = await browser.newContext({ viewport: { width: 900, height: 1200 }, deviceScaleFactor: 3 });
    const page = await context.newPage();
    await page.goto('http://localhost:4180/', { waitUntil: 'networkidle' });

    // Generate all 6 sample PDFs from a 20-bill realistic November 2026 fixture
    const results = await page.evaluate(async () => {
      const templates = await import('/src/pdf/templates/index.ts');
      const { computePeriodSummaryFromData } = await import('/src/lib/periodSummary.ts');
      const { buildPartyStatement } = await import('/src/lib/statementBuilder.ts');
      const { EGG_PRODUCT_ID } = await import('/src/lib/eggUnits.ts');

      const meta = {
        business_id: 'local_business',
        created_by: 'local_owner',
        created_at: '2026-11-01T08:00:00.000Z',
        updated_at: '2026-11-01T08:00:00.000Z',
        deleted_at: null,
        sync_status: 'synced',
      };

      const customers = [
        { id: 'c1', name: 'Al-Madina Bakers', phone: '0300-5112233', address: 'Main Bazaar, Chakwal', opening_balance: 4500, balance_receivable: 18200, total_billed: 68000, total_paid: 54300, computed_status: 'partial', ...meta },
        { id: 'c2', name: 'ملک ایگ ٹریڈرز', phone: '0345-5566778', address: 'Talagang Road, Chakwal', opening_balance: 0, balance_receivable: 9500, total_billed: 51000, total_paid: 41500, computed_status: 'partial', ...meta },
        { id: 'c3', name: 'Chakwal Super Store', phone: '0321-4433221', address: 'Bhoun Chowk, Chakwal', opening_balance: 2000, balance_receivable: 6400, total_billed: 42500, total_paid: 38100, computed_status: 'partial', ...meta },
        { id: 'c4', name: 'Bismillah Sweets', phone: '0333-9988776', address: 'Tehsil Road, Chakwal', opening_balance: 0, balance_receivable: 0, total_billed: 34000, total_paid: 34000, computed_status: 'paid', ...meta },
        { id: 'c5', name: 'Raja General Store', phone: '0312-7766554', address: 'Mureed, Chakwal', opening_balance: 1200, balance_receivable: 4200, total_billed: 25500, total_paid: 22500, computed_status: 'overdue', ...meta },
      ];

      const suppliers = [
        { id: 's1', name: 'Margalla Poultry Farm', phone: '0301-8899001', address: 'Fateh Jang Road', opening_balance: 10000, balance_payable: 24000, total_billed: 156000, total_paid: 142000, computed_status: 'partial', ...meta },
        { id: 's2', name: 'Potohar Layer Farms', phone: '0344-2233445', address: 'Kallar Kahar', opening_balance: 0, balance_payable: 0, total_billed: 78000, total_paid: 78000, computed_status: 'paid', ...meta },
      ];

      // 20 realistic sales spread across Nov 2026
      const sales = [];
      const movements = [
        { id: 'm0', product_id: EGG_PRODUCT_ID, type: 'in', quantity: 3000, reason: 'opening', reference_id: null, reference_type: 'manual', party_name: 'Opening Stock', movement_date: '2026-10-31', note: '', ...meta },
      ];
      for (let i = 0; i < 20; i++) {
        const day = String(Math.min(28, 1 + Math.floor(i * 1.4))).padStart(2, '0');
        const date = `2026-11-${day}`;
        const cust = customers[i % customers.length];
        const trays = 6 + (i % 7) * 2;
        const total = trays * 850;
        const paid = i % 4 === 0 ? 0 : i % 3 === 0 ? Math.round(total * 0.5) : total;
        sales.push({
          id: `sale_${i + 1}`,
          bill_no: `INV-${String(i + 1).padStart(4, '0')}`,
          customer_id: cust.id,
          customer_name: cust.name,
          bill_date: date,
          due_date: `2026-11-${String(Math.min(30, Number(day) + 7)).padStart(2, '0')}`,
          total_amount: total,
          paid_amount: paid,
          balance_amount: total - paid,
          status: paid === total ? 'paid' : paid > 0 ? 'partial' : 'unpaid',
          computed_status: paid === total ? 'paid' : paid > 0 ? 'partial' : 'unpaid',
          notes: '',
          ...meta,
        });
        movements.push({
          id: `ms_${i + 1}`,
          product_id: EGG_PRODUCT_ID,
          type: 'out',
          quantity: -(trays * 30),
          reason: 'sale',
          reference_id: `sale_${i + 1}`,
          reference_type: 'sale',
          party_name: `Sale - ${cust.name}`,
          movement_date: date,
          note: `INV-${String(i + 1).padStart(4, '0')}`,
          ...meta,
        });
      }

      const purchases = [
        { id: 'p1', bill_no: 'PU-0001', supplier_id: 's1', supplier_name: 'Margalla Poultry Farm', bill_date: '2026-11-03', total_amount: 78000, paid_amount: 60000, balance_amount: 18000, status: 'partial', notes: '', ...meta },
        { id: 'p2', bill_no: 'PU-0002', supplier_id: 's2', supplier_name: 'Potohar Layer Farms', bill_date: '2026-11-12', total_amount: 78000, paid_amount: 78000, balance_amount: 0, status: 'paid', notes: '', ...meta },
        { id: 'p3', bill_no: 'PU-0003', supplier_id: 's1', supplier_name: 'Margalla Poultry Farm', bill_date: '2026-11-22', total_amount: 39000, paid_amount: 33000, balance_amount: 6000, status: 'partial', notes: '', ...meta },
      ];
      movements.push(
        { id: 'mp1', product_id: EGG_PRODUCT_ID, type: 'in', quantity: 3000, reason: 'purchase', reference_id: 'p1', reference_type: 'purchase', party_name: 'Purchase - Margalla Poultry Farm', movement_date: '2026-11-03', note: 'PU-0001', ...meta },
        { id: 'mp2', product_id: EGG_PRODUCT_ID, type: 'in', quantity: 3000, reason: 'purchase', reference_id: 'p2', reference_type: 'purchase', party_name: 'Purchase - Potohar Layer Farms', movement_date: '2026-11-12', note: 'PU-0002', ...meta },
        { id: 'mp3', product_id: EGG_PRODUCT_ID, type: 'in', quantity: 1500, reason: 'purchase', reference_id: 'p3', reference_type: 'purchase', party_name: 'Purchase - Margalla Poultry Farm', movement_date: '2026-11-22', note: 'PU-0003', ...meta },
        { id: 'madj1', product_id: EGG_PRODUCT_ID, type: 'adjust', quantity: -45, reason: 'damage', reference_id: null, reference_type: 'manual', party_name: 'Broken eggs', movement_date: '2026-11-18', note: 'Transit breakage', ...meta }
      );

      const expenses = [
        { id: 'e1', category: 'transport', amount: 4500, expense_date: '2026-11-05', note: 'Loader van', ...meta },
        { id: 'e2', category: 'rent', amount: 12000, expense_date: '2026-11-10', note: 'Shop rent', ...meta },
        { id: 'e3', category: 'utilities', amount: 3200, expense_date: '2026-11-15', note: 'Electricity', ...meta },
        { id: 'e4', category: 'packaging', amount: 2800, expense_date: '2026-11-20', note: 'Empty trays', ...meta },
        { id: 'e5', category: 'transport', amount: 3500, expense_date: '2026-11-25', note: 'Delivery fuel', ...meta },
      ];

      const summary = computePeriodSummaryFromData({
        range: { startDate: '2026-11-01', endDate: '2026-11-30', label: 'Nov 2026', period: 'month' },
        sales,
        purchases,
        expenses,
        customers,
        suppliers,
        movements,
      });

      const sampleItems = [
        { id: 'si1', sale_id: 'sale_1', product_id: EGG_PRODUCT_ID, product_name: 'Egg', unit: 'tray', quantity: 10, pack_size: 30, quantity_base: 300, rate: 850, line_total: 8500, ...meta },
        { id: 'si2', sale_id: 'sale_1', product_id: EGG_PRODUCT_ID, product_name: 'Egg', unit: 'piece', quantity: 15, pack_size: 1, quantity_base: 15, rate: 30, line_total: 450, ...meta },
      ];

      const invPdf = await templates.generateSaleInvoicePdf({
        sale: { ...sales[0], total_amount: 8950, paid_amount: 5000, balance_amount: 3950, computed_status: 'partial' },
        items: sampleItems,
        customer: customers[0],
        paymentMethod: 'Cash',
      });

      const estPdf = await templates.generateEstimatePdf({
        estimateNo: 'EST-0001',
        estimateDate: '2026-11-24',
        validUntil: '2026-12-01',
        customerName: 'ملک ایگ ٹریڈرز',
        customerPhone: '0345-5566778',
        customerAddress: 'Talagang Road, Chakwal',
        totalAmount: 8950,
        notes: 'Rate valid for 7 days.',
        items: sampleItems,
      });

      const custStmt = buildPartyStatement({
        party_name: customers[0].name,
        party_phone: customers[0].phone,
        party_address: customers[0].address,
        party_type: 'customer',
        opening_balance: customers[0].opening_balance,
        bills: sales.filter((s) => s.customer_id === 'c1'),
        payments: [
          { id: 'pay1', party_type: 'customer', party_id: 'c1', party_name: customers[0].name, direction: 'in', amount: 15000, payment_date: '2026-11-16', method: 'cash', note: 'Part payment', ...meta },
        ],
        start_date: '2026-11-01',
        end_date: '2026-11-30',
      });
      const custStmtPdf = await templates.generateStatementPdf(custStmt);

      const suppStmt = buildPartyStatement({
        party_name: suppliers[0].name,
        party_phone: suppliers[0].phone,
        party_address: suppliers[0].address,
        party_type: 'supplier',
        opening_balance: suppliers[0].opening_balance,
        bills: purchases.filter((p) => p.supplier_id === 's1'),
        payments: [
          { id: 'pay2', party_type: 'supplier', party_id: 's1', party_name: suppliers[0].name, direction: 'out', amount: 10000, payment_date: '2026-11-20', method: 'bank', note: 'Bank transfer', ...meta },
        ],
        start_date: '2026-11-01',
        end_date: '2026-11-30',
      });
      const suppStmtPdf = await templates.generateStatementPdf(suppStmt);

      const reportPdf = await templates.generateSalesReportPdf(summary);
      const monthEndPdf = await templates.generateMonthEndPdf(summary);

      const toBase64 = async (blob) => {
        const buf = await blob.arrayBuffer();
        const bytes = new Uint8Array(buf);
        let bin = '';
        for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
        return btoa(bin);
      };

      return {
        'invoice-sample.pdf': await toBase64(invPdf.blob),
        'estimate-sample.pdf': await toBase64(estPdf.blob),
        'customer-statement-sample.pdf': await toBase64(custStmtPdf.blob),
        'supplier-statement-sample.pdf': await toBase64(suppStmtPdf.blob),
        'sales-report-sample.pdf': await toBase64(reportPdf.blob),
        'month-end-summary-sample.pdf': await toBase64(monthEndPdf.blob),
      };
    });

    for (const [name, b64] of Object.entries(results)) {
      const outPath = path.join(OUT_DIR, name);
      fs.writeFileSync(outPath, Buffer.from(b64, 'base64'));
      console.log(`WROTE ${outPath} (${fs.statSync(outPath).size} bytes)`);
    }
  } finally {
    await browser.close();
    viteProc.kill('SIGTERM');
    process.exit(0);
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
