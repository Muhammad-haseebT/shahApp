import { useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { C01_MobileShell } from '../components/C01_MobileShell';
import { C03_Header } from '../components/C03_Header';
import { C11_Button } from '../components/C11_Button';
import { C14_SummaryCard } from '../components/C14_SummaryCard';
import { C15_InfoBanner } from '../components/C15_InfoBanner';
import { C16_EmptyState } from '../components/C16_EmptyState';
import { Icon } from '../components/Icon';
import { useAsyncData } from '../hooks/useAsyncData';
import { useCurrentUser } from '../hooks/useCurrentUser';
import { getBusinessProfile } from '../lib/businessProfile';
import { formatDisplayDate, formatPKR } from '../lib/formatters';
import { formatQty } from '../lib/eggUnits';
import { generateEstimatePdf, shareOrDownloadPdf } from '../lib/pdfGenerator';
import { buildInvoiceShareText, openWhatsApp } from '../lib/whatsapp';
import { customerRepo, estimateRepo } from '../repositories';
import { useUIStore } from '../store/uiStore';

export function EstimateDetailScreen() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const user = useCurrentUser();
  const showToast = useUIStore((s) => s.showToast);
  const [pdfBusy, setPdfBusy] = useState(false);

  const { data: detail, loading } = useAsyncData(() => estimateRepo.getByIdWithItems(id!, true), [id]);

  if (loading) {
    return (
      <C01_MobileShell>
        <C03_Header title="Estimate" backTo="/estimates" />
        <div className="px-4 pt-6 text-sm text-muted">Loading...</div>
      </C01_MobileShell>
    );
  }

  if (!detail) {
    return (
      <C01_MobileShell>
        <C03_Header title="Estimate" backTo="/estimates" />
        <div className="px-4 pt-6">
          <C16_EmptyState title="Estimate not found" description="This estimate may have been deleted." />
        </div>
      </C01_MobileShell>
    );
  }

  const { estimate, items } = detail;
  const isVoid = estimate.deleted_at !== null;

  const handleExportPdf = async (preferShare: boolean) => {
    setPdfBusy(true);
    try {
      const custProfile = estimate.customer_id
        ? await customerRepo.getByIdWithProfile(estimate.customer_id)
        : null;
      const res = await generateEstimatePdf({
        estimateNo: estimate.estimate_no,
        estimateDate: estimate.estimate_date,
        validUntil: estimate.valid_until,
        customerName: estimate.customer_name,
        customerPhone: estimate.customer_phone || custProfile?.customer.phone,
        customerAddress: estimate.customer_address || custProfile?.customer.address,
        totalAmount: estimate.total_amount,
        notes: estimate.notes,
        items,
      });
      const outcome = await shareOrDownloadPdf(res, preferShare);
      showToast(outcome === 'shared' ? 'Estimate shared.' : `Downloaded ${res.filename}`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'PDF failed.');
    } finally {
      setPdfBusy(false);
    }
  };

  const handleShareWhatsApp = () => {
    const text = buildInvoiceShareText({
      business: getBusinessProfile().business_name,
      docLabel: 'Estimate',
      docNo: estimate.estimate_no,
      date: estimate.estimate_date,
      total: estimate.total_amount,
    });
    if (!openWhatsApp(text, estimate.customer_phone || null)) showToast('Could not open WhatsApp.');
  };

  const handleDelete = async () => {
    if (!confirm('Void this estimate? It will be excluded from lists, totals and reports.')) return;
    await estimateRepo.softDelete(estimate.id, user);
    showToast('Estimate voided.');
    navigate('/estimates', { replace: true });
  };

  return (
    <C01_MobileShell>
      <C03_Header title="Estimate" backTo="/estimates" />

      <div className="flex-1 px-4 pb-6 flex flex-col gap-4">
        <div className="flex flex-col gap-1">
          <div className="flex items-center gap-2">
            <span className="inline-flex items-center px-3 py-1 rounded-full text-[11px] font-semibold w-fit uppercase bg-soft text-primary">
              ESTIMATE
            </span>
            <span
              className={`inline-flex items-center px-3 py-1 rounded-full text-[11px] font-semibold w-fit uppercase ${
                isVoid
                  ? 'bg-border-subtle text-muted'
                  : estimate.status === 'converted'
                    ? 'bg-soft text-primary'
                    : estimate.status === 'cancelled'
                      ? 'bg-danger-bg text-danger'
                      : 'bg-warning-bg text-warning'
              }`}
            >
              {isVoid ? 'void' : estimate.status}
            </span>
          </div>
          <h2 className="text-[26px] font-bold text-deep mt-1">{estimate.estimate_no}</h2>
          <p className="text-[12px] text-muted">
            Date: {formatDisplayDate(estimate.estimate_date)} • Valid until:{' '}
            {formatDisplayDate(estimate.valid_until)}
          </p>
        </div>

        {isVoid && (
          <C15_InfoBanner
            variant="warning"
            message="This estimate is void. It is hidden from lists and reports."
          />
        )}

        <div className="bg-surface rounded-2xl px-4 py-3.5 shadow-card">
          <p className="text-[12px] text-muted">Prepared for</p>
          <p className="text-[15px] font-semibold text-ink">{estimate.customer_name}</p>
          {estimate.customer_phone && (
            <p className="text-[12px] text-muted mt-0.5">{estimate.customer_phone}</p>
          )}
          {estimate.customer_address && (
            <p className="text-[12px] text-muted">{estimate.customer_address}</p>
          )}
        </div>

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
                <span className="col-span-4 text-[13px] text-ink font-medium leading-tight">
                  {item.product_name} ({item.unit})
                </span>
                <span className="col-span-2 text-[12px] text-muted text-right whitespace-nowrap">{formatQty(item.quantity, item.unit)}</span>
                <span className="col-span-3 text-[12px] text-muted text-right">
                  {formatPKR(item.rate)}
                </span>
                <span className="col-span-3 text-[12px] font-semibold text-primary text-right">
                  {formatPKR(item.line_total)}
                </span>
              </div>
            ))}
          </div>
        </div>

        <C14_SummaryCard
          rows={[
            { label: 'Estimated Total', value: formatPKR(estimate.total_amount), tone: 'primary' },
          ]}
        />

        {estimate.status === 'open' && !isVoid && (
          <C11_Button
            variant="primary"
            onClick={() => navigate(`/sales/new?fromEstimate=${estimate.id}`)}
          >
            Convert to sale
          </C11_Button>
        )}
        {estimate.status === 'converted' && estimate.converted_sale_id && (
          <C11_Button
            variant="soft"
            onClick={() => navigate(`/sales/${estimate.converted_sale_id}`)}
          >
            View converted sale →
          </C11_Button>
        )}

        {!isVoid && (
          <>
            <div className="grid grid-cols-3 gap-2.5 mt-auto pt-2">
              <C11_Button
                size="md"
                variant="soft"
                fullWidth
                onClick={() => navigate(`/estimates/${id}/edit`)}
              >
                <Icon name="edit" size={15} />
                Edit
              </C11_Button>
              <C11_Button
                size="md"
                variant="primary"
                fullWidth
                disabled={pdfBusy}
                onClick={() => handleExportPdf(false)}
              >
                <Icon name="pdf" size={15} />
                {pdfBusy ? '...' : 'PDF'}
              </C11_Button>
              <C11_Button
                size="md"
                variant="soft"
                fullWidth
                disabled={pdfBusy}
                onClick={() => handleExportPdf(true)}
              >
                <Icon name="share" size={15} />
                Share
              </C11_Button>
            </div>

            <C11_Button size="md" variant="soft" fullWidth className="gap-1.5" onClick={handleShareWhatsApp}>
              <Icon name="share" size={15} />
              WhatsApp
            </C11_Button>

            {estimate.status === 'open' && (
              <button
                type="button"
                onClick={handleDelete}
                className="text-center text-[12px] font-semibold text-danger py-2"
              >
                Void estimate
              </button>
            )}
          </>
        )}
      </div>
    </C01_MobileShell>
  );
}
