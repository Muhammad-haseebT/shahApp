import { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { C01_MobileShell } from '../components/C01_MobileShell';
import { C03_Header } from '../components/C03_Header';
import { C07_StatusChip } from '../components/C07_StatusChip';
import { C11_Button } from '../components/C11_Button';
import { C14_SummaryCard } from '../components/C14_SummaryCard';
import { C15_InfoBanner } from '../components/C15_InfoBanner';
import { C16_EmptyState } from '../components/C16_EmptyState';
import { Icon } from '../components/Icon';
import { useAsyncData } from '../hooks/useAsyncData';
import { getBusinessProfile } from '../lib/businessProfile';
import { formatDisplayDateTime, formatPKR } from '../lib/formatters';
import { formatQty } from '../lib/eggUnits';
import {
  generateSaleInvoicePdf,
  shareOrDownloadPdf,
  type PdfGenerationResult,
} from '../lib/pdfGenerator';
import { buildInvoiceShareText, openWhatsApp } from '../lib/whatsapp';
import { customerRepo, saleRepo } from '../repositories';
import { useUIStore } from '../store/uiStore';
import type { ComputedSaleStatus } from '../types/models';

const STATUS_TINT: Record<ComputedSaleStatus, 'success' | 'warning' | 'danger' | 'neutral'> = {
  paid: 'success',
  partial: 'warning',
  unpaid: 'danger',
  overdue: 'danger',
};

export function S12_SaleBillDetailScreen() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const showToast = useUIStore((s) => s.showToast);
  const [pdfBusy, setPdfBusy] = useState(false);

  const { data: detail, loading } = useAsyncData(
    () => saleRepo.getByIdWithItems(id!, true),
    [id]
  );

  const [customerPhone, setCustomerPhone] = useState<string | null>(null);
  const [cachedPdf, setCachedPdf] = useState<PdfGenerationResult | null>(null);

  useEffect(() => {
    if (!detail) return;
    let cancelled = false;
    setCachedPdf(null);
    (async () => {
      try {
        const [custProfile, previousBalance] = await Promise.all([
          customerRepo.getByIdWithProfile(detail.sale.customer_id),
          customerRepo.getBalanceBeforeSale(detail.sale.customer_id, detail.sale),
        ]);
        if (cancelled) return;
        setCustomerPhone(custProfile?.customer.phone ?? null);
        const res = await generateSaleInvoicePdf({
          sale: detail.sale,
          items: detail.items,
          customer: custProfile?.customer ?? null,
          previousBalance,
        });
        if (!cancelled) setCachedPdf(res);
      } catch {
        // Ignore background pre-generation errors; PDF button still works on demand
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [detail]);

  const handleShareWhatsApp = () => {
    if (!detail) return;
    const text = buildInvoiceShareText({
      business: getBusinessProfile().business_name,
      docLabel: 'Invoice',
      docNo: detail.sale.bill_no,
      date: detail.sale.bill_date,
      partyName: detail.sale.customer_name,
      lines: detail.items,
      total: detail.sale.total_amount,
      paid: detail.sale.paid_amount,
      balance: detail.sale.balance_amount,
    });
    if (!openWhatsApp(text, customerPhone)) showToast('Could not open WhatsApp.');
  };

  const handleExportPdf = async (preferShare: boolean) => {
    if (!detail) return;
    if (preferShare && cachedPdf) {
      try {
        const outcome = await shareOrDownloadPdf(cachedPdf, true);
        showToast(outcome === 'shared' ? 'Invoice shared.' : `Downloaded ${cachedPdf.filename}`);
      } catch (err) {
        showToast(err instanceof Error ? err.message : 'Share failed.');
      }
      return;
    }
    setPdfBusy(true);
    try {
      const [custProfile, previousBalance] = await Promise.all([
        customerRepo.getByIdWithProfile(detail.sale.customer_id),
        customerRepo.getBalanceBeforeSale(detail.sale.customer_id, detail.sale),
      ]);
      const res = await generateSaleInvoicePdf({
        sale: detail.sale,
        items: detail.items,
        customer: custProfile?.customer ?? null,
        previousBalance,
      });
      const outcome = await shareOrDownloadPdf(res, preferShare);
      showToast(outcome === 'shared' ? 'Invoice shared.' : `Downloaded ${res.filename}`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'PDF generation failed.');
    } finally {
      setPdfBusy(false);
    }
  };

  if (loading) {
    return (
      <C01_MobileShell>
        <C03_Header title="Sale Bill" backTo="/sales" />
        <div className="px-4 pt-6 text-sm text-muted">Loading...</div>
      </C01_MobileShell>
    );
  }

  if (!detail) {
    return (
      <C01_MobileShell>
        <C03_Header title="Sale Bill" backTo="/sales" />
        <div className="px-4 pt-6">
          <C16_EmptyState title="Bill not found" description="This sale record may have been deleted." />
        </div>
      </C01_MobileShell>
    );
  }

  const { sale, items } = detail;
  const status = sale.computed_status;
  const isVoid = sale.deleted_at !== null;

  return (
    <C01_MobileShell>
      <C03_Header title="Sale Bill" backTo="/sales" />

      <div className="flex-1 px-4 pb-6 flex flex-col gap-4">
        {/* Type Chip + Bill No */}
        <div className="flex flex-col gap-1.5">
          <C07_StatusChip
            status={
              isVoid
                ? 'void'
                : STATUS_TINT[status] === 'success'
                  ? 'paid'
                  : (status as 'partial' | 'unpaid' | 'overdue')
            }
          />
          <span className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-soft w-fit">
            <Icon name="sale" size={13} className="text-success" />
            <span className="text-[12px] font-semibold text-success uppercase">SALE</span>
          </span>
          <h2 className="text-[28px] font-bold text-deep mt-1">{sale.bill_no}</h2>
          <p className="text-[12px] text-muted">{formatDisplayDateTime(sale.created_at)}</p>
        </div>

        {isVoid && (
          <C15_InfoBanner
            variant="warning"
            message="This bill is void. It is excluded from totals, stock and reports."
          />
        )}

        {/* Customer Card */}
        <button
          type="button"
          onClick={() => navigate(`/customers/${sale.customer_id}`)}
          className="w-full text-left bg-surface rounded-2xl px-4 py-3.5 shadow-card flex items-center gap-3"
        >
          <span className="w-10 h-10 rounded-full bg-soft flex items-center justify-center shrink-0">
            <Icon name="customer" size={18} className="text-primary" />
          </span>
          <div>
            <p className="text-[12px] text-muted">Customer</p>
            <p className="text-[14px] font-semibold text-ink">{sale.customer_name}</p>
          </div>
        </button>

        {/* Items Table */}
        <div className="bg-surface rounded-2xl shadow-card overflow-hidden">
          <div className="bg-soft px-4 py-2.5 grid grid-cols-12 gap-1">
            <span className="col-span-4 text-[12px] font-semibold text-deep">Item</span>
            <span className="col-span-2 text-[12px] font-semibold text-deep text-right">Qty</span>
            <span className="col-span-3 text-[12px] font-semibold text-deep text-right">Rate</span>
            <span className="col-span-3 text-[12px] font-semibold text-deep text-right">Amount</span>
          </div>
          <div className="divide-y divide-border-subtle">
            {items.map((item) => (
              <div key={item.id} className="px-4 py-2.5 grid grid-cols-12 gap-1 items-center">
                <span className="col-span-4 text-[13px] text-ink font-medium leading-tight">{item.product_name}</span>
                <span className="col-span-2 text-[12px] text-muted text-right whitespace-nowrap">{formatQty(item.quantity, item.unit)}</span>
                <span className="col-span-3 text-[12px] text-muted text-right whitespace-nowrap">{formatPKR(item.rate)}</span>
                <span className="col-span-3 text-[12px] font-semibold text-primary text-right whitespace-nowrap">{formatPKR(item.line_total)}</span>
              </div>
            ))}
          </div>
        </div>

        {/* Totals */}
        <C14_SummaryCard
          rows={[
            { label: 'Total', value: formatPKR(sale.total_amount), tone: 'primary' },
            { label: 'Paid', value: formatPKR(sale.paid_amount), tone: 'primary' },
            { label: 'Balance', value: formatPKR(sale.balance_amount), tone: sale.balance_amount > 0 ? 'warning' : 'primary' },
          ]}
        />

        {/* Action Row */}
        {!isVoid && (
          <>
            <div className="grid grid-cols-3 gap-2.5 mt-auto pt-2">
              <C11_Button size="md" variant="soft" fullWidth className="gap-1.5" onClick={() => navigate(`/sales/${id}/edit`)}>
                <Icon name="edit" size={15} />
                Edit
              </C11_Button>
              <C11_Button size="md" variant="primary" fullWidth className="gap-1.5" disabled={pdfBusy} onClick={() => void handleExportPdf(false)}>
                <Icon name="pdf" size={15} />
                {pdfBusy ? '...' : 'PDF'}
              </C11_Button>
              <C11_Button size="md" variant="soft" fullWidth className="gap-1.5" disabled={pdfBusy} onClick={() => void handleExportPdf(true)}>
                <Icon name="share" size={15} />
                {cachedPdf ? 'Share' : 'Preparing PDF'}
              </C11_Button>
            </div>
            <C11_Button size="md" variant="soft" fullWidth className="gap-1.5" onClick={handleShareWhatsApp}>
              <Icon name="share" size={15} />
              WhatsApp
            </C11_Button>
          </>
        )}
      </div>
    </C01_MobileShell>
  );
}
