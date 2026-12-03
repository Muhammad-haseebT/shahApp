import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { C01_MobileShell } from '../components/C01_MobileShell';
import { C03_Header } from '../components/C03_Header';
import { C10_FormField } from '../components/C10_FormField';
import { C11_Button } from '../components/C11_Button';
import { updateSupabasePassword } from '../lib/authSession';
import { SuccessModal } from './SuccessModal';

const MIN_PASSWORD_LENGTH = 6;
// OPEN_QUESTIONS: "current must match login" — mock/local only. No real auth.

export function S42_ChangePasswordScreen() {
  const navigate = useNavigate();
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [confirm, setConfirm] = useState('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [showSuccess, setShowSuccess] = useState(false);

  const validate = () => {
    if (!current.trim()) return 'Current password is required.';
    if (!next.trim()) return 'New password is required.';
    if (next.length < MIN_PASSWORD_LENGTH)
      return `New password must be at least ${MIN_PASSWORD_LENGTH} characters.`;
    if (next !== confirm) return 'New password and confirm password do not match.';
    return null;
  };

  const handleSave = async () => {
    const err = validate();
    if (err) { setErrorMsg(err); return; }
    setErrorMsg(null);
    setSaving(true);
    try {
      const { error: updErr } = await updateSupabasePassword(next, current);
      if (updErr) {
        setErrorMsg(updErr);
        return;
      }
      setShowSuccess(true);
    } catch (e) {
      setErrorMsg(e instanceof Error ? e.message : 'Failed to update password.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <C01_MobileShell>
      <C03_Header title="Change Password" backTo="/settings" />

      <div className="flex-1 px-4 pb-8 flex flex-col gap-4">
        <C10_FormField
          label="Current password"
          type="password"
          value={current}
          onChange={(e) => setCurrent(e.target.value)}
          placeholder="••••••••"
        />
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

        {errorMsg && (
          <p role="alert" className="text-[12px] text-danger font-medium">{errorMsg}</p>
        )}

        <div className="mt-auto pt-4">
          <C11_Button onClick={handleSave} disabled={saving}>
            {saving ? 'Updating…' : 'Update password'}
          </C11_Button>
        </div>
      </div>
      <SuccessModal
        open={showSuccess}
        title="Changes saved"
        body="Your password has been updated successfully."
        buttonLabel="Done"
        onAction={() => navigate('/settings', { replace: true })}
      />
    </C01_MobileShell>
  );
}
