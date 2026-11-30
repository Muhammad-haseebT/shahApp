import { useNavigate } from 'react-router-dom';
import { C01_MobileShell } from '../components/C01_MobileShell';
import { C03_Header } from '../components/C03_Header';
import { C11_Button } from '../components/C11_Button';
import { Icon } from '../components/Icon';

export function S08_RecoverySentScreen() {
  const navigate = useNavigate();

  return (
    <C01_MobileShell showTopAccent={false}>
      <C03_Header title="" backTo="/forgot-password" />
      <div className="flex-1 flex flex-col px-4 pt-12">
        <div className="text-center">
          <h1 className="text-[28px] font-bold text-deep leading-tight">Check your inbox</h1>
          <p className="mt-2 text-[14px] text-muted">
            We sent a reset link to your registered email.
          </p>
        </div>

        <div className="mt-8 mx-4 bg-surface rounded-xl border border-border-subtle p-5 flex items-center gap-3.5 shadow-card">
          <span className="w-8 h-8 rounded-full bg-soft flex items-center justify-center shrink-0">
            <Icon name="success" size={18} className="text-success" />
          </span>
          <div>
            <p className="text-[14px] font-semibold text-primary">Link sent successfully</p>
            <p className="text-[12px] text-muted mt-0.5">Expires in 30 minutes</p>
          </div>
        </div>

        <div className="mt-8">
          <C11_Button variant="soft" onClick={() => navigate('/login')}>
            Back to login
          </C11_Button>
        </div>
      </div>
    </C01_MobileShell>
  );
}
