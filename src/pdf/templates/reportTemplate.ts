import { formatStock, getEggsPerTray } from '../../lib/eggUnits';
import { formatPKR } from '../../lib/formatters';
import { renderSignatureBlock } from '../../lib/signature';
import type { PeriodChartBucket, PeriodSummary } from '../../lib/periodSummary';
import { escapeHtml, renderHtmlPagesToPdf, type PdfGenerationResult } from './letterheadLayout';

function formatCompactAxis(v: number): string {
  if (v === 0) return '0';
  if (v >= 1_000_000) return `${(v / 1_000_000).toFixed(1)}M`;
  if (v >= 1_000) return `${Math.round(v / 1_000)}k`;
  return String(v);
}

/**
 * Print-specific SVG sized to full content width (~174mm x 60mm => 658 x 227 viewBox).
 * Grouped bars: Sale (navy #0B193D) + Expense (crimson #8B1E24), y-axis ticks + gridlines,
 * peak day highlighted, value labels on tallest bars.
 */
export function buildPrintReportChartSvg(
  buckets: PeriodChartBucket[],
  periodKind: PeriodSummary['periodKind']
): string {
  const W = 658;
  const H = 227;
  const padL = 46;
  const padR = 12;
  const padT = 26;
  const padB = 28;
  const plotW = W - padL - padR;
  const plotH = H - padT - padB;

  if (buckets.length === 0) {
    return `<svg viewBox="0 0 ${W} ${H}" width="100%" style="display:block;">
      <text x="${W / 2}" y="${H / 2}" text-anchor="middle" fill="#6B7280" font-size="11">No data in selected period</text>
    </svg>`;
  }

  const maxVal = Math.max(
    1,
    ...buckets.map((b) => Math.max(b.saleAmount, b.expenseAmount))
  );
  // Peak sale bucket
  let peakIdx = 0;
  for (let i = 1; i < buckets.length; i++) {
    if (buckets[i].saleAmount > buckets[peakIdx].saleAmount) peakIdx = i;
  }
  const hasPeak = buckets[peakIdx].saleAmount > 0;

  // Threshold for value labels on tallest bars (top 2 sale bars or >= 75% of maxVal)
  const sortedSales = [...buckets].map((b) => b.saleAmount).sort((a, b) => b - a);
  const labelThreshold = sortedSales[Math.min(1, sortedSales.length - 1)] || maxVal;

  const gridLines = [0, 0.25, 0.5, 0.75, 1]
    .map((ratio) => {
      const y = padT + plotH * (1 - ratio);
      const val = Math.round(maxVal * ratio);
      return `
        <line x1="${padL}" y1="${y.toFixed(1)}" x2="${W - padR}" y2="${y.toFixed(1)}" stroke="#E5E7EB" stroke-width="1" />
        <text x="${padL - 6}" y="${(y + 3).toFixed(1)}" text-anchor="end" fill="#6B7280" font-size="9">${formatCompactAxis(val)}</text>
      `;
    })
    .join('');

  const slotW = plotW / buckets.length;
  const groupW = Math.min(26, Math.max(6, slotW * 0.72));
  const showExpense = periodKind !== 'customer';
  const barW = showExpense ? Math.max(3, (groupW - 2) / 2) : Math.max(6, groupW);

  const barsSvg = buckets
    .map((b, idx) => {
      const cx = padL + idx * slotW + slotW / 2;
      const saleH = b.saleAmount > 0 ? Math.max(2, (b.saleAmount / maxVal) * plotH) : 0;
      const expH = b.expenseAmount > 0 ? Math.max(2, (b.expenseAmount / maxVal) * plotH) : 0;
      const saleX = showExpense ? cx - barW - 1 : cx - barW / 2;
      const expX = cx + 1;
      const saleY = padT + plotH - saleH;
      const expY = padT + plotH - expH;
      const isPeak = hasPeak && idx === peakIdx;

      // X-axis label readability: for month show day 1, 5, 10, 15, 20, 25, 30/last (or every 5th)
      const dayNum = idx + 1;
      const showLabel =
        periodKind !== 'month' ||
        dayNum === 1 ||
        dayNum % 5 === 0 ||
        idx === buckets.length - 1;

      const peakHighlight = isPeak
        ? `<rect x="${(cx - groupW / 2 - 3).toFixed(1)}" y="${padT}" width="${(groupW + 6).toFixed(1)}" height="${plotH}" rx="3" fill="#F3F4F6" />`
        : '';

      const saleFill = isPeak ? '#1E3A8A' : '#0B193D';
      const showValLabel = b.saleAmount > 0 && b.saleAmount >= labelThreshold;

      return `
        ${peakHighlight}
        ${saleH > 0 ? `<rect x="${saleX.toFixed(1)}" y="${saleY.toFixed(1)}" width="${barW.toFixed(1)}" height="${saleH.toFixed(1)}" rx="2" fill="${saleFill}" />` : ''}
        ${showExpense && expH > 0 ? `<rect x="${expX.toFixed(1)}" y="${expY.toFixed(1)}" width="${barW.toFixed(1)}" height="${expH.toFixed(1)}" rx="2" fill="#8B1E24" />` : ''}
        ${showValLabel ? `<text x="${cx.toFixed(1)}" y="${Math.max(11, saleY - 4).toFixed(1)}" text-anchor="middle" fill="#0B193D" font-size="8.5" font-weight="700">${formatCompactAxis(b.saleAmount)}</text>` : ''}
        ${showLabel ? `<text x="${cx.toFixed(1)}" y="${H - 10}" text-anchor="middle" fill="${isPeak ? '#0B193D' : '#6B7280'}" font-size="9" font-weight="${isPeak ? '700' : '500'}">${escapeHtml(b.label)}</text>` : ''}
      `;
    })
    .join('');

  return `
    <svg viewBox="0 0 ${W} ${H}" width="100%" style="display:block;">
      ${gridLines}
      <line x1="${padL}" y1="${padT + plotH}" x2="${W - padR}" y2="${padT + plotH}" stroke="#9CA3AF" stroke-width="1" />
      ${barsSvg}
    </svg>
  `;
}

export async function generateSalesReportPdf(summary: PeriodSummary): Promise<PdfGenerationResult> {
  const eggsPerTray = getEggsPerTray();
  const chartSvg = buildPrintReportChartSvg(summary.chartBuckets, summary.periodKind);

  const topCustomersRows =
    summary.top5Customers.length > 0
      ? summary.top5Customers
          .map(
            (c) => `
          <tr>
            <td style="padding:6px 8px;border-bottom:1px solid #E5E7EB;font-size:9.5pt;color:#4B5563;">#${c.rank}</td>
            <td style="padding:6px 8px;border-bottom:1px solid #E5E7EB;font-size:9.5pt;font-weight:600;color:#111827;" dir="auto">${escapeHtml(c.name)}</td>
            <td style="padding:6px 8px;border-bottom:1px solid #E5E7EB;font-size:9.5pt;color:#4B5563;text-align:right;">${c.bills}</td>
            <td style="padding:6px 8px;border-bottom:1px solid #E5E7EB;font-size:9.5pt;font-weight:700;color:#0B193D;text-align:right;">${formatPKR(c.amount)}</td>
          </tr>`
          )
          .join('')
      : `<tr><td colspan="4" style="padding:10px;text-align:center;font-size:9.5pt;color:#6B7280;">No sales in this period.</td></tr>`;

  const expenseCatRows =
    summary.expensesByCategory.length > 0
      ? summary.expensesByCategory
          .map(
            (e) => `
          <tr>
            <td style="padding:6px 8px;border-bottom:1px solid #E5E7EB;font-size:9.5pt;font-weight:600;color:#111827;text-transform:capitalize;">${escapeHtml(e.category)}</td>
            <td style="padding:6px 8px;border-bottom:1px solid #E5E7EB;width:36%;">
              <div style="display:flex;align-items:center;gap:6px;">
                <div style="flex:1;height:6px;background:#F3F4F6;border-radius:99px;overflow:hidden;">
                  <div style="width:${e.percent}%;height:100%;background:#8B1E24;border-radius:99px;"></div>
                </div>
                <span style="font-size:8.5pt;color:#4B5563;width:32px;text-align:right;">${e.percent}%</span>
              </div>
            </td>
            <td style="padding:6px 8px;border-bottom:1px solid #E5E7EB;font-size:9.5pt;font-weight:700;color:#8B1E24;text-align:right;">${formatPKR(e.amount)}</td>
          </tr>`
          )
          .join('')
      : `<tr><td colspan="3" style="padding:10px;text-align:center;font-size:9.5pt;color:#6B7280;">No expenses in this period.</td></tr>`;

  const page1Body = `
    <div style="display:flex;justify-content:space-between;align-items:flex-end;margin-bottom:14px;border-bottom:1.5px solid #0B193D;padding-bottom:8px;">
      <div>
        <div style="font-size:15pt;font-weight:800;color:#0B193D;letter-spacing:0.3px;">SALES &amp; EXPENSE REPORT</div>
        <div style="font-size:10pt;color:#4B5563;margin-top:2px;">Period: <strong>${escapeHtml(summary.periodLabel)}</strong> (${escapeHtml(summary.startDate)} to ${escapeHtml(summary.endDate)})</div>
      </div>
      <div style="font-size:9pt;color:#4B5563;">Generated: ${escapeHtml(summary.generatedDate)}</div>
    </div>

    <div style="display:grid;grid-template-columns:repeat(4,1fr);gap:10px;margin-bottom:12px;">
      <div style="background:#F9FAFB;border:1px solid #D1D5DB;border-radius:8px;padding:10px;">
        <div style="font-size:8.5pt;color:#4B5563;font-weight:600;">Total Sale</div>
        <div style="font-size:12pt;font-weight:800;color:#0B193D;margin-top:3px;">${formatPKR(summary.totalSale)}</div>
      </div>
      <div style="background:#F9FAFB;border:1px solid #D1D5DB;border-radius:8px;padding:10px;">
        <div style="font-size:8.5pt;color:#4B5563;font-weight:600;">Total Purchase</div>
        <div style="font-size:12pt;font-weight:800;color:#374151;margin-top:3px;">${formatPKR(summary.totalPurchase)}</div>
      </div>
      <div style="background:#F9FAFB;border:1px solid #D1D5DB;border-radius:8px;padding:10px;">
        <div style="font-size:8.5pt;color:#4B5563;font-weight:600;">Total Expense</div>
        <div style="font-size:12pt;font-weight:800;color:#8B1E24;margin-top:3px;">${formatPKR(summary.totalExpense)}</div>
      </div>
      <div style="background:#0B193D;border:1px solid #0B193D;border-radius:8px;padding:10px;color:#FFFFFF;">
        <div style="font-size:8.5pt;color:#E5E7EB;font-weight:600;">Net Profit</div>
        <div style="font-size:12pt;font-weight:800;color:#FFFFFF;margin-top:3px;">${formatPKR(summary.netProfit)}</div>
      </div>
    </div>

    <div style="display:grid;grid-template-columns:repeat(4,1fr);gap:10px;background:#F9FAFB;border:1px solid #E5E7EB;border-radius:8px;padding:8px 12px;margin-bottom:14px;">
      <div>
        <div style="font-size:8pt;color:#6B7280;">Bills Issued</div>
        <div style="font-size:10pt;font-weight:700;color:#111827;">${summary.billsIssued}</div>
      </div>
      <div>
        <div style="font-size:8pt;color:#6B7280;">Eggs Sold</div>
        <div style="font-size:10pt;font-weight:700;color:#111827;">${escapeHtml(formatStock(summary.eggsSoldPieces, eggsPerTray))}</div>
      </div>
      <div>
        <div style="font-size:8pt;color:#6B7280;">Receivable (End)</div>
        <div style="font-size:10pt;font-weight:700;color:#0B193D;">${formatPKR(summary.receivableAtEnd)}</div>
      </div>
      <div>
        <div style="font-size:8pt;color:#6B7280;">Payable (End)</div>
        <div style="font-size:10pt;font-weight:700;color:#8B1E24;">${formatPKR(summary.payableAtEnd)}</div>
      </div>
    </div>

    <div style="border:1px solid #D1D5DB;border-radius:8px;padding:12px 14px;">
      <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px;">
        <div style="font-size:10.5pt;font-weight:700;color:#0B193D;">Sales vs Expense Overview</div>
        <div style="display:flex;gap:12px;font-size:8.5pt;color:#4B5563;">
          <span><span style="display:inline-block;width:9px;height:9px;background:#0B193D;border-radius:2px;margin-right:4px;"></span>Sale</span>
          <span><span style="display:inline-block;width:9px;height:9px;background:#8B1E24;border-radius:2px;margin-right:4px;"></span>Expense</span>
        </div>
      </div>
      ${chartSvg}
    </div>
  `;

  const page2Body = `
    <div style="display:flex;justify-content:space-between;align-items:flex-end;margin-bottom:14px;border-bottom:1.5px solid #0B193D;padding-bottom:8px;">
      <div style="font-size:13pt;font-weight:800;color:#0B193D;">SALES &amp; EXPENSE REPORT — BREAKDOWN</div>
      <div style="font-size:9.5pt;color:#4B5563;">${escapeHtml(summary.periodLabel)}</div>
    </div>

    <div style="margin-bottom:18px;">
      <div style="font-size:11pt;font-weight:700;color:#0B193D;margin-bottom:8px;">Top 5 Customers</div>
      <table style="width:100%;border-collapse:collapse;border:1px solid #E5E7EB;">
        <thead>
          <tr style="background:#0B193D;color:#FFFFFF;">
            <th style="padding:7px 10px;text-align:left;font-size:9pt;">Rank</th>
            <th style="padding:7px 10px;text-align:left;font-size:9pt;">Customer</th>
            <th style="padding:7px 10px;text-align:right;font-size:9pt;">Bills</th>
            <th style="padding:7px 10px;text-align:right;font-size:9pt;">Total Amount</th>
          </tr>
        </thead>
        <tbody>${topCustomersRows}</tbody>
      </table>
    </div>

    <div>
      <div style="font-size:11pt;font-weight:700;color:#0B193D;margin-bottom:8px;">Expenses by Category</div>
      <table style="width:100%;border-collapse:collapse;border:1px solid #E5E7EB;">
        <thead>
          <tr style="background:#0B193D;color:#FFFFFF;">
            <th style="padding:7px 10px;text-align:left;font-size:9pt;">Category</th>
            <th style="padding:7px 10px;text-align:left;font-size:9pt;">Share of Expenses</th>
            <th style="padding:7px 10px;text-align:right;font-size:9pt;">Amount</th>
          </tr>
        </thead>
        <tbody>${expenseCatRows}</tbody>
      </table>
    </div>
    <div style="margin-top:16px;display:flex;justify-content:flex-end;">
      ${renderSignatureBlock('reports')}
    </div>
  `;

  return renderHtmlPagesToPdf(
    [page1Body, page2Body],
    `sales-report-${summary.periodLabel.replace(/\s+/g, '_')}.pdf`
  );
}
