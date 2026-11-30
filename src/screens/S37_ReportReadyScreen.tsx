import { useNavigate } from 'react-router-dom';
import { C01_MobileShell } from '../components/C01_MobileShell';
import { C03_Header } from '../components/C03_Header';
import { C11_Button } from '../components/C11_Button';
import { Icon } from '../components/Icon';

export function S37_ReportReadyScreen() {
  const navigate = useNavigate();

  const handleDownload = () => {
    // Spec: "No file is created in this prototype."
    // OPEN_QUESTIONS: PDF generation deferred; Web Share API not used here.
  };

  const handleShare = () => {
    // Spec: "No file is created in this prototype."
  };

  return (
    <C01_MobileShell>
      <C03_Header title="Report ready" backTo="/reports" />

      <div className="flex-1 px-4 pb-8 flex flex-col items-center">
        {/* Mint icon circle */}
        <div className="mt-16 w-20 h-20 rounded-full bg-soft flex items-center justify-center">
          <Icon name="pdf" size={36} className="text-primary" />
        </div>

        <h2 className="mt-8 text-[16px] font-semibold text-deep text-center">Report generated</h2>

        <p className="mt-4 text-[14px] text-muted text-center px-4">
          Your November report preview is ready to download or share.
        </p>

        <p className="mt-4 text-[12px] text-muted text-center">
          No file is created in this prototype.
        </p>

        {/* Action row */}
        <div className="grid grid-cols-2 gap-3 w-full mt-12">
          <C11_Button variant="primary" onClick={handleDownload} className="min-h-[48px]">
            Download PDF
          </C11_Button>
          <C11_Button variant="soft" onClick={handleShare} className="min-h-[48px]">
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
