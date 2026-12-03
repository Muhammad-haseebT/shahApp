import { addDaysISODate, formatDisplayDate, formatPKR } from '../../lib/formatters';
import { getInvoiceSettings } from '../../lib/invoiceSettings';
import { formatUnitDescription } from '../../lib/eggUnits';
import type { InvoiceLineView } from './invoiceTemplate';
import { escapeHtml, renderHtmlPagesToPdf, type PdfGenerationResult } from './letterheadLayout';

export interface EstimatePdfInput {
  estimateNo: string;
  estimateDate: string;
  validUntil?: string;
  customerName: string;
  customerPhone?: string;
  customerAddress?: string;
  totalAmount: number;
  notes?: string;
  items: InvoiceLineView[];
}

export async function generateEstimatePdf(input: EstimatePdfInput): Promise<PdfGenerationResult> {
  const invSettings = getInvoiceSettings();
  const validUntil =
    input.validUntil || addDaysISODate(input.estimateDate, invSettings.estimate_valid_days ?? 7);

  const ROWS_PER_PAGE = 12;
  const chunks: InvoiceLineView[][] = [];
  for (let i = 0; i < input.items.length; i += ROWS_PER_PAGE) {
    chunks.push(input.items.slice(i, i + ROWS_PER_PAGE));
  }
  if (chunks.length === 0) chunks.push([]);

  const pagesHtml = chunks.map((chunk, pageIdx) => {
    const isFirst = pageIdx === 0;
    const isLast = pageIdx === chunks.length - 1;
    const startIdx = pageIdx * ROWS_PER_PAGE;

    const topBlock = isFirst
      ? `
        <div style="display:flex;justify-content:space-between;align-items:baseline;margin-bottom:4px;">
          <div style="font-size:15pt;font-weight:800;color:#8B1E24;letter-spacing:0.5px;">ESTIMATE</div>
          <div style="font-size:9pt;color:#4B5563;">Valid until: <strong style="color:#111827;">${escapeHtml(formatDisplayDate(validUntil))}</strong></div>
        </div>
        <div style="font-size:9pt;color:#4B5563;font-style:italic;margin-bottom:12px;">
          Estimated invoice - not a final bill
        </div>
        <div style="margin-bottom:14px;">
          <div style="font-size:9pt;color:#4B5563;text-transform:uppercase;font-weight:700;">Prepared For</div>
          <div style="font-size:13pt;font-weight:700;color:#111827;margin-top:2px;line-height:1.25;" dir="auto">${escapeHtml(input.customerName)}</div>
          ${input.customerPhone ? `<div style="font-size:9pt;color:#4B5563;margin-top:2px;">${escapeHtml(input.customerPhone)}</div>` : ''}
          ${input.customerAddress ? `<div style="font-size:9pt;color:#4B5563;margin-top:1px;" dir="auto">${escapeHtml(input.customerAddress)}</div>` : ''}
        </div>
      `
      : `<div style="font-size:9pt;color:#4B5563;margin-bottom:10px;">Estimate <strong>${escapeHtml(input.estimateNo)}</strong> — Page ${pageIdx + 1}/${chunks.length}</div>`;

    const rowsHtml = chunk
      .map(
        (item, idx) => `
        <tr style="border-bottom:1px solid #E5E7EB;">
          <td style="padding:7px 6px;font-size:10.5pt;color:#4B5563;">${startIdx + idx + 1}</td>
          <td style="padding:7px 6px;font-size:10.5pt;font-weight:600;color:#111827;" dir="auto">${escapeHtml(formatUnitDescription(item.unit, item.pack_size, item.product_name))}</td>
          <td style="padding:7px 6px;font-size:10.5pt;text-transform:capitalize;color:#4B5563;">${escapeHtml(item.unit)}</td>
          <td style="padding:7px 6px;font-size:10.5pt;text-align:right;color:#111827;">${item.quantity}</td>
          <td style="padding:7px 6px;font-size:10.5pt;text-align:right;color:#4B5563;">${formatPKR(item.rate)}</td>
          <td style="padding:7px 6px;font-size:10.5pt;text-align:right;font-weight:600;color:#111827;">${formatPKR(item.line_total)}</td>
        </tr>
      `
      )
      .join('');

    const bottomBlock = isLast
      ? `
        <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:20px;margin-top:14px;">
          <div style="flex:1;font-size:10.5pt;color:#4B5563;">
            ${
              input.notes
                ? `<div style="padding:8px 10px;background:#F9FAFB;border:1px solid #E5E7EB;border-radius:6px;font-size:10pt;">
                    <strong style="color:#4B5563;">Notes:</strong> <span dir="auto" style="color:#111827;">${escapeHtml(input.notes)}</span>
                  </div>`
                : ''
            }
          </div>
          <div style="width:290px;flex-shrink:0;background:#FFFFFF;border:1px solid #D1D5DB;border-radius:8px;padding:10px 12px;">
            <div style="display:flex;justify-content:space-between;font-size:12pt;font-weight:800;color:#0B193D;">
              <span>Estimated Total</span>
              <span>${formatPKR(input.totalAmount)}</span>
            </div>
          </div>
        </div>
        <div style="margin-top:18px;text-align:center;font-size:9pt;color:#4B5563;font-style:italic;">
          Thank you for your business!
        </div>
      `
      : '';

    return `
      ${topBlock}
      <table style="width:100%;table-layout:fixed;border-collapse:collapse;">
        <colgroup>
          <col style="width:6%;" />
          <col style="width:36%;" />
          <col style="width:12%;" />
          <col style="width:10%;" />
          <col style="width:16%;" />
          <col style="width:20%;" />
        </colgroup>
        <thead>
          <tr style="background:#F3F4F6;color:#0B193D;border-top:1.5px solid #0B193D;border-bottom:1.5px solid #0B193D;">
            <th style="padding:7px 6px;font-size:9.5pt;font-weight:700;text-align:left;">#</th>
            <th style="padding:7px 6px;font-size:9.5pt;font-weight:700;text-align:left;">Description</th>
            <th style="padding:7px 6px;font-size:9.5pt;font-weight:700;text-align:left;">Unit</th>
            <th style="padding:7px 6px;font-size:9.5pt;font-weight:700;text-align:right;">Qty</th>
            <th style="padding:7px 6px;font-size:9.5pt;font-weight:700;text-align:right;">Rate</th>
            <th style="padding:7px 6px;font-size:9.5pt;font-weight:700;text-align:right;">Amount</th>
          </tr>
        </thead>
        <tbody>${rowsHtml}</tbody>
      </table>
      ${bottomBlock}
    `;
  });

  return renderHtmlPagesToPdf(pagesHtml, `${input.estimateNo}.pdf`, {
    refNo: input.estimateNo,
    dateStr: formatDisplayDate(input.estimateDate),
    refLabel: 'Estimate #:',
  });
}
