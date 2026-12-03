import { useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { C01_MobileShell } from '../components/C01_MobileShell';
import { C03_Header } from '../components/C03_Header';
import { C10_FormField } from '../components/C10_FormField';
import { C11_Button } from '../components/C11_Button';
import { updateSupabasePassword } from '../lib/authSession';
import { SuccessModal } from './SuccessModal';

const MIN_PASSWORD_LENGTH = 6;

export function ResetPasswordScreen() {
  const navigate = useNavigate();
  const [next, setNext] = useState('');
  const [confirm, setConfirm] = useState('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [showSuccess, setShowSuccess] = useState(false);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!next.trim() || next.length < MIN_PASSWORD_LENGTH) {
      setErrorMsg(`Password must be at least ${MIN_PASSWORD_LENGTH} characters.`);
      return;
    }
    if (next !== confirm) {
      setErrorMsg('Passwords do not match.');
      return;
    }
    setErrorMsg(null);
    setSaving(true);
    try {
      const { error } = await updateSupabasePassword(next);
      if (error) {
        setErrorMsg(error);
        return;
      }
      setShowSuccess(true);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to reset password.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <C01_MobileShell>
      <C03_Header title="Reset Password" backTo="/login" />
      <form onSubmit={handleSubmit} className="flex-1 px-4 pb-8 flex flex-col gap-4">
        <C10_FormField
          label="New password"
          type="password"
          value={next}
          onChange={(e) => setNext(e.target.value)}
          placeholder="••••••••"
        />
        <C10_FormField
          label="Confirm password"
          type="password"
          value={confirm}
          onChange={(e) => setConfirm(e.target.value)}
          placeholder="••••••••"
        />
        {errorMsg && <p className="text-[12px] text-danger">{errorMsg}</p>}
        <C11_Button type="submit" disabled={saving}>
          {saving ? 'Updating...' : 'Set new password'}
        </C11_Button>
      </form>
      <SuccessModal
        open={showSuccess}
        title="Password updated"
        body="Your password has been reset. You can now sign in."
        buttonLabel="Go to login"
        onAction={() => navigate('/login', { replace: true })}
      />
    </C01_MobileShell>
  );
}
