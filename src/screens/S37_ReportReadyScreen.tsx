import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { C01_MobileShell } from '../components/C01_MobileShell';
import { C03_Header } from '../components/C03_Header';
import { C11_Button } from '../components/C11_Button';
import { Icon } from '../components/Icon';
import { getTodayISODate } from '../lib/formatters';
import { buildPeriodSummary } from '../lib/periodSummary';
import { generateSalesReportPdf, shareOrDownloadPdf } from '../lib/pdfGenerator';
import { useUIStore } from '../store/uiStore';

export function S37_ReportReadyScreen() {
  const navigate = useNavigate();
  const showToast = useUIStore((s) => s.showToast);
  const [busy, setBusy] = useState(false);

  const handleExport = async (preferShare: boolean) => {
    setBusy(true);
    try {
      const today = getTodayISODate();
      const monthPrefix = today.slice(0, 7);
      const start = `${monthPrefix}-01`;
      const summary = await buildPeriodSummary({
        startDate: start,
        endDate: today,
        label: monthPrefix,
        period: 'month',
      });
      const res = await generateSalesReportPdf(summary);
      const outcome = await shareOrDownloadPdf(res, preferShare);
      showToast(outcome === 'shared' ? 'Report shared.' : `Downloaded ${res.filename}`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'PDF generation failed.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <C01_MobileShell>
      <C03_Header title="Report ready" backTo="/reports" />

      <div className="flex-1 px-4 pb-8 flex flex-col items-center">
        {/* Mint icon circle */}
        <div className="mt-16 w-20 h-20 rounded-full bg-soft flex items-center justify-center">
          <Icon name="pdf" size={36} className="text-primary" />
        </div>

        <h2 className="mt-8 text-[16px] font-semibold text-deep text-center">Report ready</h2>

        <p className="mt-4 text-[14px] text-muted text-center px-4">
          Your monthly report is ready to download or share on your business letterhead.
        </p>

        {/* Action row */}
        <div className="grid grid-cols-2 gap-3 w-full mt-12">
          <C11_Button variant="primary" disabled={busy} onClick={() => handleExport(false)} className="min-h-[48px]">
            {busy ? 'Generating...' : 'Download PDF'}
          </C11_Button>
          <C11_Button variant="soft" disabled={busy} onClick={() => handleExport(true)} className="min-h-[48px]">
            Share
          </C11_Button>
        </div>

        {/* Back to reports */}
        <div className="mt-auto w-full pt-8">
          <C11_Button variant="soft" onClick={() => navigate('/reports')}>
            Back to reports
          </C11_Button>
        </div>
      </div>
    </C01_MobileShell>
  );
}
