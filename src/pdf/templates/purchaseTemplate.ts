import { formatUnitDescription } from '../../lib/eggUnits';
import { formatDisplayDate, formatPKR } from '../../lib/formatters';
import { computeInvoiceBalances } from '../../lib/invoiceBalances';
import { renderSignatureBlock } from '../../lib/signature';
import { initialPaidOf } from '../../repositories/dexie/partyCache';
import type { PurchaseItemRecord, PurchaseRecord, SupplierWithBalance } from '../../types/models';
import { escapeHtml, renderHtmlPagesToPdf, type PdfGenerationResult } from './letterheadLayout';

export interface PurchaseLineView {
  product_name: string;
  unit: string;
  quantity: number;
  pack_size?: number;
  rate: number;
  line_total: number;
}

export function formatEggPurchaseLineDescription(item: PurchaseLineView): string {
  return formatUnitDescription(item.unit, item.pack_size, item.product_name);
}

export interface GeneratePurchaseInvoicePdfParams {
  purchase: PurchaseRecord;
  items: PurchaseItemRecord[];
  supplier: SupplierWithBalance | null;
}

export async function generatePurchaseInvoicePdf(
  params: GeneratePurchaseInvoicePdfParams
): Promise<PdfGenerationResult> {
  const { purchase, items, supplier } = params;

  const { paidAtBilling, balanceAtBilling, statusAtBilling } = computeInvoiceBalances({
    total: Math.round(purchase.total_amount),
    initialPaid: initialPaidOf(purchase),
    previousBalance: 0,
  });

  const statusColor =
    statusAtBilling === 'paid'
      ? '#0B193D'
      : statusAtBilling === 'partial'
        ? '#4B5563'
        : '#8B1E24';

  const ROWS_PER_PAGE = 12;
  const chunks: PurchaseItemRecord[][] = [];
  for (let i = 0; i < items.length; i += ROWS_PER_PAGE) {
    chunks.push(items.slice(i, i + ROWS_PER_PAGE));
  }
  if (chunks.length === 0) chunks.push([]);

  const pagesHtml = chunks.map((chunk, pageIdx) => {
    const isFirst = pageIdx === 0;
    const isLast = pageIdx === chunks.length - 1;
    const startIdx = pageIdx * ROWS_PER_PAGE;

    const topBlock = isFirst
      ? `
        <div style="font-size:15pt;font-weight:800;color:#0B193D;letter-spacing:0.5px;margin-bottom:10px;">PURCHASE BILL</div>
        <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:16px;margin-bottom:14px;">
          <div style="min-width:0;flex:1;">
            <div style="font-size:9pt;color:#4B5563;text-transform:uppercase;font-weight:700;">Bill From</div>
            <div style="font-size:13pt;font-weight:700;color:#111827;margin-top:2px;line-height:1.25;" dir="auto">${escapeHtml(purchase.supplier_name)}</div>
            ${supplier?.phone ? `<div style="font-size:9pt;color:#4B5563;margin-top:2px;">${escapeHtml(supplier.phone)}</div>` : ''}
            ${supplier?.address ? `<div style="font-size:9pt;color:#4B5563;margin-top:1px;" dir="auto">${escapeHtml(supplier.address)}</div>` : ''}
          </div>
          <div style="display:inline-flex;align-items:center;justify-content:center;flex-shrink:0;white-space:nowrap;border:2px solid ${statusColor};color:${statusColor};padding:6px 14px;border-radius:6px;font-size:10.5pt;font-weight:800;line-height:1.2;text-transform:uppercase;">
            ${escapeHtml(statusAtBilling)}
          </div>
        </div>
      `
      : `<div style="font-size:9pt;color:#4B5563;margin-bottom:10px;">Purchase <strong>${escapeHtml(purchase.bill_no)}</strong> — Page ${pageIdx + 1}/${chunks.length}</div>`;

    const rowsHtml = chunk
      .map(
        (item, idx) => `
        <tr style="border-bottom:1px solid #E5E7EB;">
          <td style="padding:7px 6px;font-size:10.5pt;color:#4B5563;">${startIdx + idx + 1}</td>
          <td style="padding:7px 6px;font-size:10.5pt;font-weight:600;color:#111827;" dir="auto">${escapeHtml(formatEggPurchaseLineDescription(item))}</td>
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
              purchase.notes
                ? `<div style="padding:8px 10px;background:#F9FAFB;border:1px solid #E5E7EB;border-radius:6px;font-size:10pt;">
                    <strong style="color:#4B5563;">Notes:</strong> <span dir="auto" style="color:#111827;">${escapeHtml(purchase.notes)}</span>
                  </div>`
                : ''
            }
          </div>
          <div style="width:290px;flex-shrink:0;background:#FFFFFF;border:1px solid #D1D5DB;border-radius:8px;padding:10px 12px;">
            <div style="display:flex;justify-content:space-between;font-size:11pt;margin-bottom:5px;">
              <span style="color:#4B5563;">Total</span>
              <span style="font-weight:700;color:#111827;">${formatPKR(purchase.total_amount)}</span>
            </div>
            <div style="display:flex;justify-content:space-between;font-size:11pt;margin-bottom:5px;">
              <span style="color:#4B5563;">Paid</span>
              <span style="font-weight:600;color:#0B193D;">${formatPKR(paidAtBilling)}</span>
            </div>
            <div style="display:flex;justify-content:space-between;font-size:11.5pt;font-weight:700;border-top:1px solid #D1D5DB;padding-top:5px;">
              <span>Bill Balance</span>
              <span style="color:${balanceAtBilling > 0 ? '#8B1E24' : '#0B193D'};">${formatPKR(balanceAtBilling)}</span>
            </div>
          </div>
        </div>

        <div style="margin-top:22px;padding-top:10px;border-top:1px solid #E5E7EB;display:flex;justify-content:space-between;align-items:flex-end;font-size:9pt;color:#4B5563;">
          <div>Received by: ___________________________</div>
          ${renderSignatureBlock('purchase')}
        </div>
        <div style="margin-top:10px;text-align:center;font-size:9pt;color:#4B5563;font-style:italic;">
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

  return renderHtmlPagesToPdf(pagesHtml, `${purchase.bill_no}.pdf`, {
    refNo: purchase.bill_no,
    dateStr: formatDisplayDate(purchase.bill_date),
    refLabel: 'Ref #:',
  });
}
