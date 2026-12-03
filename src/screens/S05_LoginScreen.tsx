import { useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { C01_MobileShell } from '../components/C01_MobileShell';
import { C10_FormField } from '../components/C10_FormField';
import { C11_Button } from '../components/C11_Button';
import { Icon } from '../components/Icon';
import {
  adoptLocalBusinessRecords,
  discardPreLoginLocalRecords,
  isSupabaseConfigured,
  signInWithSupabaseEmail,
} from '../lib/authSession';
import { useUIStore } from '../store/uiStore';
import { syncNow } from '../sync';

interface LoginScreenProps {
  initialErrorMode?: boolean;
}

export function S05_LoginScreen({ initialErrorMode = false }: LoginScreenProps) {
  const navigate = useNavigate();
  const setLoggedIn = useUIStore((s) => s.setLoggedIn);

  const [phoneOrEmail, setPhoneOrEmail] = useState(
    initialErrorMode ? 'invalid-user' : ''
  );
  const [password, setPassword] = useState(initialErrorMode ? '1234' : '');
  const [errors, setErrors] = useState<{ phoneOrEmail?: string; password?: string }>(
    initialErrorMode
      ? {
          phoneOrEmail: 'Enter a valid phone number or email.',
          password: 'Password is incorrect.',
        }
      : {}
  );

  const [submitting, setSubmitting] = useState(false);
  const [adoptionPrompt, setAdoptionPrompt] = useState<{
    count: number;
    businessId: string;
    userId: string;
  } | null>(null);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!isSupabaseConfigured()) {
      setErrors({});
      setLoggedIn(true);
      navigate('/dashboard', { replace: true });
      return;
    }

    const email = phoneOrEmail.trim();
    if (!email || !email.includes('@')) {
      setErrors({ phoneOrEmail: 'Enter your registered email address.' });
      return;
    }
    if (!password) {
      setErrors({ password: 'Password is required.' });
      return;
    }

    setErrors({});
    setSubmitting(true);
    try {
      const res = await signInWithSupabaseEmail(email, password);
      if (!res.ok) {
        setErrors(res.field === 'email' ? { phoneOrEmail: res.message } : { password: res.message });
        return;
      }
      if ((res.pendingAdoptionCount ?? 0) > 0 && res.businessId && res.userId) {
        setAdoptionPrompt({
          count: res.pendingAdoptionCount!,
          businessId: res.businessId,
          userId: res.userId,
        });
        return;
      }
      setLoggedIn(true);
      void syncNow();
      navigate('/dashboard', { replace: true });
    } catch (err) {
      setErrors({
        password: err instanceof Error ? err.message : 'Unable to sign in. Check connection.',
      });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <C01_MobileShell showTopAccent={false}>
      <div className="flex-1 flex flex-col px-4 pt-6 pb-8">
        {/* Top-left dot mark */}
        <div className="flex items-center justify-between">
          <button
            type="button"
            onClick={() => navigate('/splash')}
            aria-label="Back to splash"
            className="min-w-[44px] min-h-[44px] -ml-2 rounded-full flex items-center justify-center"
          >
            <span className="w-8 h-8 rounded-full bg-soft flex items-center justify-center">
              <Icon name="back" size={18} className="text-deep" />
            </span>
          </button>
          <Link
            to={initialErrorMode ? '/login' : '/login-error'}
            className="text-[11px] text-muted underline"
          >
            {initialErrorMode ? 'Normal view' : 'Preview S06 error'}
          </Link>
        </div>

        {/* Brand Pill */}
        <div className="mt-6 flex justify-center">
          <span className="inline-flex items-center justify-center px-8 h-10 rounded-full bg-soft text-primary text-[16px] font-bold tracking-wider">
            KAZMI EGGS
          </span>
        </div>

        {/* Heading */}
        <div className="mt-10">
          <h1 className="text-[28px] font-bold text-deep leading-tight">Welcome back</h1>
          <p className="mt-1.5 text-[14px] text-muted">Sign in to manage your business.</p>
        </div>

        {/* Form */}
        <form onSubmit={handleSubmit} className="mt-7 flex flex-col gap-4">
          <C10_FormField
            label={isSupabaseConfigured() ? 'Email' : 'Phone or email'}
            leftIcon="phone"
            value={phoneOrEmail}
            onChange={(e) => {
              setPhoneOrEmail(e.target.value);
              if (errors.phoneOrEmail) setErrors((prev) => ({ ...prev, phoneOrEmail: undefined }));
            }}
            placeholder={isSupabaseConfigured() ? 'you@example.com' : '03XX-XXXXXXX'}
            error={errors.phoneOrEmail}
          />

          <C10_FormField
            label="Password"
            type="password"
            leftIcon="lock"
            value={password}
            onChange={(e) => {
              setPassword(e.target.value);
              if (errors.password) setErrors((prev) => ({ ...prev, password: undefined }));
            }}
            placeholder="••••••••"
            error={errors.password}
          />

          <div className="flex justify-end">
            <Link to="/forgot-password" className="text-[14px] font-semibold text-primary">
              Forgot password?
            </Link>
          </div>

          <div className="mt-2">
            <C11_Button type="submit" disabled={submitting}>
              {submitting ? 'Signing in...' : initialErrorMode ? 'Try again' : 'Login'}
            </C11_Button>
          </div>
        </form>

        <p className="mt-6 text-center text-[12px] text-muted">
          By continuing you agree to the app terms.
        </p>
      </div>

      {adoptionPrompt && (
        <div
          className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Local records found"
        >
          <div className="bg-surface rounded-2xl p-5 w-full max-w-sm shadow-xl flex flex-col gap-3">
            <h2 className="text-[17px] font-bold text-deep">
              Found {adoptionPrompt.count} local {adoptionPrompt.count === 1 ? 'record' : 'records'} from before login
            </h2>
            <p className="text-[13px] text-muted">
              Choose whether to discard these pre-login records (recommended) or upload them to your business account.
            </p>
            <div className="grid grid-cols-2 gap-2.5 pt-2">
              <C11_Button
                type="button"
                variant="soft"
                size="md"
                onClick={async () => {
                  await adoptLocalBusinessRecords(adoptionPrompt.businessId, adoptionPrompt.userId);
                  setAdoptionPrompt(null);
                  setLoggedIn(true);
                  void syncNow();
                  navigate('/dashboard', { replace: true });
                }}
              >
                Upload
              </C11_Button>
              <C11_Button
                type="button"
                size="md"
                onClick={async () => {
                  await discardPreLoginLocalRecords(adoptionPrompt.businessId, adoptionPrompt.userId);
                  setAdoptionPrompt(null);
                  setLoggedIn(true);
                  void syncNow();
                  navigate('/dashboard', { replace: true });
                }}
              >
                Discard
              </C11_Button>
            </div>
          </div>
        </div>
      )}
    </C01_MobileShell>
  );
}
