import { generateEstimatePdf } from './estimateTemplate';
import { generatePurchaseInvoicePdf } from './purchaseTemplate';
import { generateSaleInvoicePdf } from './invoiceTemplate';
import { shareOrDownloadPdf, type PdfGenerationResult } from './letterheadLayout';
import { generateMonthEndPdf } from './monthEndTemplate';
import { generateSalesReportPdf } from './reportTemplate';
import { generateStatementPdf } from './statementTemplate';

export const PDF_TEMPLATES = {
  invoice: generateSaleInvoicePdf,
  estimate: generateEstimatePdf,
  purchase: generatePurchaseInvoicePdf,
  statement: generateStatementPdf,
  report: generateSalesReportPdf,
  monthEnd: generateMonthEndPdf,
} as const;

export type PdfTemplateKey = keyof typeof PDF_TEMPLATES;

export {
  generateEstimatePdf,
  generateMonthEndPdf,
  generatePurchaseInvoicePdf,
  generateSaleInvoicePdf,
  generateSalesReportPdf,
  generateStatementPdf,
  shareOrDownloadPdf,
  type PdfGenerationResult,
};
