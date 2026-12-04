import { formatStock, getEggsPerTray } from '../../lib/eggUnits';
import { formatPKR } from '../../lib/formatters';
import { renderSignatureBlock } from '../../lib/signature';
import type { PeriodSummary } from '../../lib/periodSummary';
import { escapeHtml, renderHtmlPagesToPdf, type PdfGenerationResult } from './letterheadLayout';

export async function generateMonthEndPdf(summary: PeriodSummary): Promise<PdfGenerationResult> {
  const eggsPerTray = getEggsPerTray();
  const pctOfSale = (val: number) =>
    summary.totalSale > 0 ? Math.round((val / summary.totalSale) * 100) : 0;

  const breakdownRows = [
    { label: 'Sale', amount: summary.totalSale, color: '#0B193D', pct: summary.totalSale > 0 ? 100 : 0 },
    { label: 'Purchase', amount: summary.totalPurchase, color: '#4B5563', pct: pctOfSale(summary.totalPurchase) },
    { label: 'Expense', amount: summary.totalExpense, color: '#8B1E24', pct: pctOfSale(summary.totalExpense) },
  ]
    .map(
      (r) => `
      <div style="display:flex;align-items:center;gap:10px;margin-bottom:8px;">
        <span style="width:70px;font-size:9.5pt;font-weight:600;color:#374151;">${r.label}</span>
        <div style="flex:1;height:9px;background:#F3F4F6;border-radius:99px;overflow:hidden;">
          <div style="width:${Math.min(100, Math.max(0, r.pct))}%;height:100%;background:${r.color};border-radius:99px;"></div>
        </div>
        <span style="width:44px;font-size:8.5pt;color:#4B5563;text-align:right;">${r.pct}%</span>
        <span style="width:100px;font-size:9.5pt;font-weight:700;color:#111827;text-align:right;">${formatPKR(r.amount)}</span>
      </div>`
    )
    .join('');

  const { stockSummary: st } = summary;
  const stockRows = [
    { label: 'Opening Stock', pieces: st.openingPieces },
    { label: 'Purchased (+)', pieces: st.purchasedPieces },
    { label: 'Sold (-)', pieces: st.soldPieces },
    { label: 'Damaged / Adjusted', pieces: st.adjustedPieces },
    { label: 'Closing Stock', pieces: st.closingPieces, bold: true },
  ]
    .map(
      (r) => `
      <tr style="${r.bold ? 'background:#F9FAFB;font-weight:700;' : ''}">
        <td style="padding:6px 10px;border-bottom:1px solid #E5E7EB;font-size:9.5pt;color:#111827;">${r.label}</td>
        <td style="padding:6px 10px;border-bottom:1px solid #E5E7EB;font-size:9.5pt;color:${r.bold ? '#0B193D' : '#374151'};text-align:right;">${escapeHtml(formatStock(r.pieces, eggsPerTray))}</td>
        <td style="padding:6px 10px;border-bottom:1px solid #E5E7EB;font-size:9pt;color:#6B7280;text-align:right;">${r.pieces.toLocaleString('en-PK')} pcs</td>
      </tr>`
    )
    .join('');

  const top3Rows =
    summary.top3OutstandingCustomers.length > 0
      ? summary.top3OutstandingCustomers
          .map(
            (c) => `
          <tr>
            <td style="padding:5px 8px;border-bottom:1px solid #E5E7EB;font-size:9.5pt;font-weight:600;color:#111827;" dir="auto">${escapeHtml(c.name)}</td>
            <td style="padding:5px 8px;border-bottom:1px solid #E5E7EB;font-size:9pt;color:#4B5563;">${escapeHtml(c.phone)}</td>
            <td style="padding:5px 8px;border-bottom:1px solid #E5E7EB;font-size:9.5pt;font-weight:700;color:#8B1E24;text-align:right;">${formatPKR(c.balance)}</td>
          </tr>`
          )
          .join('')
      : `<tr><td colspan="3" style="padding:8px;text-align:center;font-size:9pt;color:#6B7280;">No outstanding receivables.</td></tr>`;

  const expRows =
    summary.expensesByCategory.length > 0
      ? summary.expensesByCategory
          .map(
            (e) => `
          <tr>
            <td style="padding:5px 8px;border-bottom:1px solid #E5E7EB;font-size:9.5pt;font-weight:600;color:#111827;text-transform:capitalize;">${escapeHtml(e.category)}</td>
            <td style="padding:5px 8px;border-bottom:1px solid #E5E7EB;font-size:9pt;color:#4B5563;text-align:right;">${e.percent}%</td>
            <td style="padding:5px 8px;border-bottom:1px solid #E5E7EB;font-size:9.5pt;font-weight:700;color:#8B1E24;text-align:right;">${formatPKR(e.amount)}</td>
          </tr>`
          )
          .join('')
      : `<tr><td colspan="3" style="padding:8px;text-align:center;font-size:9pt;color:#6B7280;">No expenses recorded.</td></tr>`;

  const page1Body = `
    <div style="display:flex;justify-content:space-between;align-items:flex-end;margin-bottom:12px;border-bottom:1.5px solid #0B193D;padding-bottom:8px;">
      <div>
        <div style="font-size:15pt;font-weight:800;color:#0B193D;letter-spacing:0.3px;">MONTH-END SUMMARY</div>
        <div style="font-size:10pt;color:#4B5563;margin-top:2px;">Period: <strong>${escapeHtml(summary.periodLabel)}</strong> (${escapeHtml(summary.startDate)} to ${escapeHtml(summary.endDate)})</div>
      </div>
      <div style="font-size:9pt;color:#4B5563;">Generated: ${escapeHtml(summary.generatedDate)}</div>
    </div>

    <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;margin-bottom:14px;">
      <div style="background:#F9FAFB;border:1px solid #D1D5DB;border-radius:8px;padding:10px 12px;">
        <div style="font-size:9pt;color:#4B5563;font-weight:600;">Total Sale</div>
        <div style="font-size:13pt;font-weight:800;color:#0B193D;margin-top:3px;">${formatPKR(summary.totalSale)}</div>
      </div>
      <div style="background:#F9FAFB;border:1px solid #D1D5DB;border-radius:8px;padding:10px 12px;">
        <div style="font-size:9pt;color:#4B5563;font-weight:600;">Total Purchase</div>
        <div style="font-size:13pt;font-weight:800;color:#374151;margin-top:3px;">${formatPKR(summary.totalPurchase)}</div>
      </div>
      <div style="background:#F9FAFB;border:1px solid #D1D5DB;border-radius:8px;padding:10px 12px;">
        <div style="font-size:9pt;color:#4B5563;font-weight:600;">Total Expense</div>
        <div style="font-size:13pt;font-weight:800;color:#8B1E24;margin-top:3px;">${formatPKR(summary.totalExpense)}</div>
      </div>
      <div style="background:#0B193D;border:1px solid #0B193D;border-radius:8px;padding:10px 12px;color:#FFFFFF;">
        <div style="font-size:9pt;color:#E5E7EB;font-weight:600;">Net Profit</div>
        <div style="font-size:13pt;font-weight:800;color:#FFFFFF;margin-top:3px;">${formatPKR(summary.netProfit)}</div>
      </div>
    </div>

    <div style="border:1px solid #D1D5DB;border-radius:8px;padding:12px 14px;margin-bottom:14px;">
      <div style="font-size:10.5pt;font-weight:700;color:#0B193D;margin-bottom:8px;">Breakdown (% of Sale)</div>
      ${breakdownRows}
    </div>

    <div>
      <div style="font-size:10.5pt;font-weight:700;color:#0B193D;margin-bottom:6px;">Egg Stock Summary</div>
      <table style="width:100%;border-collapse:collapse;border:1px solid #E5E7EB;">
        <thead>
          <tr style="background:#0B193D;color:#FFFFFF;">
            <th style="padding:7px 10px;text-align:left;font-size:9pt;">Movement</th>
            <th style="padding:7px 10px;text-align:right;font-size:9pt;">Trays + Eggs</th>
            <th style="padding:7px 10px;text-align:right;font-size:9pt;">Pieces</th>
          </tr>
        </thead>
        <tbody>${stockRows}</tbody>
      </table>
    </div>
  `;

  const page2Body = `
    <div style="display:flex;justify-content:space-between;align-items:flex-end;margin-bottom:14px;border-bottom:1.5px solid #0B193D;padding-bottom:8px;">
      <div style="font-size:13pt;font-weight:800;color:#0B193D;">MONTH-END SUMMARY — BALANCES &amp; EXPENSES</div>
      <div style="font-size:9.5pt;color:#4B5563;">${escapeHtml(summary.periodLabel)}</div>
    </div>

    <div style="margin-bottom:18px;">
      <div style="font-size:11pt;font-weight:700;color:#0B193D;margin-bottom:8px;">Receivables &amp; Payables Snapshot</div>
      <div style="display:grid;grid-template-columns:1fr 1fr;gap:12px;margin-bottom:10px;">
        <div style="background:#F9FAFB;border:1px solid #D1D5DB;border-radius:8px;padding:10px 12px;">
          <div style="font-size:8.5pt;color:#6B7280;">Total Receivable at Month End</div>
          <div style="font-size:12pt;font-weight:800;color:#0B193D;margin-top:2px;">${formatPKR(summary.receivableAtEnd)}</div>
        </div>
        <div style="background:#F9FAFB;border:1px solid #D1D5DB;border-radius:8px;padding:10px 12px;">
          <div style="font-size:8.5pt;color:#6B7280;">Total Payable at Month End</div>
          <div style="font-size:12pt;font-weight:800;color:#8B1E24;margin-top:2px;">${formatPKR(summary.payableAtEnd)}</div>
        </div>
      </div>
      <table style="width:100%;border-collapse:collapse;border:1px solid #E5E7EB;">
        <thead>
          <tr style="background:#0B193D;color:#FFFFFF;">
            <th style="padding:7px 10px;text-align:left;font-size:9pt;">Top 3 Outstanding Customers</th>
            <th style="padding:7px 10px;text-align:left;font-size:9pt;">Phone</th>
            <th style="padding:7px 10px;text-align:right;font-size:9pt;">Balance</th>
          </tr>
        </thead>
        <tbody>${top3Rows}</tbody>
      </table>
    </div>

    <div style="margin-bottom:24px;">
      <div style="font-size:11pt;font-weight:700;color:#0B193D;margin-bottom:8px;">Expenses by Category</div>
      <table style="width:100%;border-collapse:collapse;border:1px solid #E5E7EB;">
        <thead>
          <tr style="background:#0B193D;color:#FFFFFF;">
            <th style="padding:7px 10px;text-align:left;font-size:9pt;">Category</th>
            <th style="padding:7px 10px;text-align:right;font-size:9pt;">Share</th>
            <th style="padding:7px 10px;text-align:right;font-size:9pt;">Amount</th>
          </tr>
        </thead>
        <tbody>${expRows}</tbody>
      </table>
    </div>

    <div style="border-top:1px solid #E5E7EB;padding-top:14px;display:flex;justify-content:space-between;align-items:flex-end;">
      <div style="font-size:9pt;color:#4B5563;">Formula: <strong>Net profit = Sale - Purchase - Expense</strong></div>
      <div style="display:flex;gap:32px;font-size:9.5pt;color:#374151;align-items:flex-end;">
        ${renderSignatureBlock('reports')}
        <div style="min-width:140px;border-top:1px solid #374151;padding-top:4px;text-align:center;">Prepared by</div>
        <div style="min-width:140px;border-top:1px solid #374151;padding-top:4px;text-align:center;">Checked by</div>
      </div>
    </div>
  `;

  return renderHtmlPagesToPdf(
    [page1Body, page2Body],
    `month-end-summary-${summary.periodLabel.replace(/\s+/g, '_')}.pdf`
  );
}
