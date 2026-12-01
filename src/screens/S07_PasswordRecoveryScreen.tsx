import { useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { C01_MobileShell } from '../components/C01_MobileShell';
import { C03_Header } from '../components/C03_Header';
import { C10_FormField } from '../components/C10_FormField';
import { C11_Button } from '../components/C11_Button';
import { sendSupabasePasswordReset } from '../lib/authSession';

export function S07_PasswordRecoveryScreen() {
  const navigate = useNavigate();
  const [identifier, setIdentifier] = useState('owner@eggtraders.pk');
  const [error, setError] = useState<string | undefined>();
  const [sending, setSending] = useState(false);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const email = identifier.trim();
    if (!email) {
      setError('Enter your registered email.');
      return;
    }
    setSending(true);
    const { error: resetErr } = await sendSupabasePasswordReset(email);
    setSending(false);
    if (resetErr) {
      setError(resetErr);
      return;
    }
    setError(undefined);
    navigate('/recovery-sent', { state: { identifier: email } });
  };

  return (
    <C01_MobileShell showTopAccent={false}>
      <C03_Header title="" backTo="/login" />
      <div className="flex-1 flex flex-col px-4 pt-12">
        <div className="text-center">
          <h1 className="text-[28px] font-bold text-deep leading-tight">Reset password</h1>
          <p className="mt-2 text-[14px] text-muted">
            Enter your registered email or phone.
          </p>
        </div>

        <form onSubmit={handleSubmit} className="mt-8 flex flex-col gap-6">
          <C10_FormField
            label="Email or phone"
            value={identifier}
            onChange={(e) => {
              setIdentifier(e.target.value);
              if (error) setError(undefined);
            }}
            placeholder="owner@eggtraders.pk"
            error={error}
          />
          <C11_Button type="submit" disabled={sending}>
            {sending ? 'Sending...' : 'Send reset link'}
          </C11_Button>
        </form>
      </div>
    </C01_MobileShell>
  );
}
