import { formatDisplayDate, formatPKR, formatStatementBalance } from '../../lib/formatters';
import type { PartyStatementData } from '../../lib/statementBuilder';
import { escapeHtml, renderHtmlPagesToPdf, type PdfGenerationResult } from './letterheadLayout';

export async function generateStatementPdf(statement: PartyStatementData): Promise<PdfGenerationResult> {
  const ROWS_PER_PAGE = 16;
  const chunks: (typeof statement.rows)[] = [];
  for (let i = 0; i < statement.rows.length; i += ROWS_PER_PAGE) {
    chunks.push(statement.rows.slice(i, i + ROWS_PER_PAGE));
  }
  if (chunks.length === 0) chunks.push([]);

  const pagesHtml = chunks.map((chunk, pageIdx) => {
    const isFirst = pageIdx === 0;
    const isLast = pageIdx === chunks.length - 1;

    const headerInfo = isFirst
      ? `
        <div style="font-size:15pt;font-weight:800;color:#0B193D;letter-spacing:0.5px;margin-bottom:10px;">
          ${statement.party_type === 'customer' ? 'CUSTOMER STATEMENT' : 'SUPPLIER STATEMENT'}
        </div>
        <div style="display:flex;justify-content:space-between;margin-bottom:14px;">
          <div>
            <div style="font-size:13pt;font-weight:700;color:#111827;" dir="auto">${escapeHtml(statement.party_name)}</div>
            ${statement.party_phone ? `<div style="font-size:9pt;color:#4B5563;">${escapeHtml(statement.party_phone)}</div>` : ''}
          </div>
          <div style="text-align:right;font-size:9pt;color:#4B5563;">
            <div>Period: <strong style="color:#111827;">${escapeHtml(formatDisplayDate(statement.start_date))}</strong> – <strong style="color:#111827;">${escapeHtml(formatDisplayDate(statement.end_date))}</strong></div>
            <div style="margin-top:4px;">Opening Balance: <strong style="color:#0B193D;">${formatStatementBalance(statement.period_opening_balance)}</strong></div>
          </div>
        </div>
      `
      : `<div style="font-size:9pt;color:#4B5563;margin-bottom:10px;">Statement — <strong dir="auto">${escapeHtml(statement.party_name)}</strong> (Page ${pageIdx + 1}/${chunks.length})</div>`;

    const rowsHtml =
      chunk.length === 0
        ? `<tr><td colspan="6" style="padding:16px;text-align:center;font-size:10.5pt;color:#4B5563;">No transactions in this period.</td></tr>`
        : chunk
            .map(
              (r) => `
          <tr style="border-bottom:1px solid #E5E7EB;">
            <td style="padding:6px;font-size:10.5pt;">${escapeHtml(formatDisplayDate(r.date))}</td>
            <td style="padding:6px;font-size:10.5pt;">${escapeHtml(r.ref)}</td>
            <td style="padding:6px;font-size:10.5pt;" dir="auto">${escapeHtml(r.description)}</td>
            <td style="padding:6px;font-size:10.5pt;text-align:right;">${r.debit ? formatPKR(r.debit) : '—'}</td>
            <td style="padding:6px;font-size:10.5pt;text-align:right;">${r.credit ? formatPKR(r.credit) : '—'}</td>
            <td style="padding:6px;font-size:10.5pt;text-align:right;font-weight:600;">${formatStatementBalance(r.running_balance)}</td>
          </tr>
        `
            )
            .join('');

    const footerTotals = isLast
      ? `
        <div style="margin-top:14px;display:flex;justify-content:flex-end;">
          <div style="width:290px;background:#FFFFFF;border:1px solid #D1D5DB;border-radius:8px;padding:10px;">
            <div style="display:flex;justify-content:space-between;font-size:11pt;margin-bottom:4px;">
              <span style="color:#4B5563;">Period Opening</span>
              <span>${formatStatementBalance(statement.period_opening_balance)}</span>
            </div>
            <div style="display:flex;justify-content:space-between;font-size:11pt;margin-bottom:4px;">
              <span style="color:#4B5563;">Total Billed</span>
              <span>${formatPKR(statement.total_debit)}</span>
            </div>
            <div style="display:flex;justify-content:space-between;font-size:11pt;margin-bottom:4px;">
              <span style="color:#4B5563;">Total Paid</span>
              <span>${formatPKR(statement.total_credit)}</span>
            </div>
            <div style="display:flex;justify-content:space-between;font-size:12pt;font-weight:800;border-top:1px solid #D1D5DB;padding-top:6px;color:#0B193D;">
              <span>Closing Balance</span>
              <span>${formatStatementBalance(statement.closing_balance)}</span>
            </div>
          </div>
        </div>
      `
      : '';

    return `
      ${headerInfo}
      <table style="width:100%;border-collapse:collapse;">
        <thead>
          <tr style="background:#F3F4F6;color:#0B193D;border-top:1.5px solid #0B193D;border-bottom:1.5px solid #0B193D;">
            <th style="padding:6px;font-size:9.5pt;font-weight:700;text-align:left;">Date</th>
            <th style="padding:6px;font-size:9.5pt;font-weight:700;text-align:left;">Ref</th>
            <th style="padding:6px;font-size:9.5pt;font-weight:700;text-align:left;">Description</th>
            <th style="padding:6px;font-size:9.5pt;font-weight:700;text-align:right;">Debit</th>
            <th style="padding:6px;font-size:9.5pt;font-weight:700;text-align:right;">Credit</th>
            <th style="padding:6px;font-size:9.5pt;font-weight:700;text-align:right;">Balance</th>
          </tr>
        </thead>
        <tbody>${rowsHtml}</tbody>
      </table>
      ${footerTotals}
    `;
  });

  const safeName = statement.party_name.replace(/[^a-zA-Z0-9_-]/g, '_');
  return renderHtmlPagesToPdf(
    pagesHtml,
    `statement-${safeName}-${statement.start_date}.pdf`,
    { dateStr: formatDisplayDate(statement.end_date) }
  );
}
