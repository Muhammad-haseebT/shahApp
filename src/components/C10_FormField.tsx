import { useId, useState, type InputHTMLAttributes } from 'react';
import { Icon, type IconName } from './Icon';

interface FormFieldProps extends InputHTMLAttributes<HTMLInputElement> {
  label: string;
  error?: string;
  leftAccent?: boolean;
  leftIcon?: IconName;
  onTapSelect?: () => void;
}

export function C10_FormField({
  label,
  error,
  leftAccent = false,
  leftIcon,
  onTapSelect,
  type,
  className = '',
  ...rest
}: FormFieldProps) {
  const inputId = useId();
  const [showPassword, setShowPassword] = useState(false);
  const isPassword = type === 'password';
  const isPhone = !type && label.toLowerCase().includes('phone');
  const resolvedType = isPhone ? 'tel' : type;
  const effectiveType = isPassword && showPassword ? 'text' : resolvedType;
  const resolvedInputMode =
    rest.inputMode ?? (resolvedType === 'number' ? 'numeric' : isPhone ? 'tel' : undefined);

  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={inputId} className="text-[12px] text-muted font-medium">{label}</label>
      <div
        onClick={onTapSelect}
        className={`relative flex items-center bg-surface h-[52px] rounded-xl border overflow-hidden ${
          error ? 'border-danger' : 'border-border-subtle'
        } ${onTapSelect ? 'cursor-pointer' : ''}`}
      >
        {leftAccent && <span className="w-1 h-full bg-primary shrink-0" />}
        {leftIcon && <Icon name={leftIcon} size={18} className="text-muted ml-3.5 shrink-0" />}
        <input
          {...rest}
          id={inputId}
          type={effectiveType}
          inputMode={resolvedInputMode}
          readOnly={Boolean(onTapSelect) || rest.readOnly}
          className={`w-full h-full bg-transparent ${leftIcon ? 'px-3' : 'px-4'} text-[14px] text-ink placeholder:text-muted/70 focus:outline-none ${
            onTapSelect ? 'cursor-pointer' : ''
          } ${className}`}
        />
        {isPassword && (
          <button
            type="button"
            onClick={() => setShowPassword((prev) => !prev)}
            aria-label={showPassword ? 'Hide password' : 'Show password'}
            className="min-w-[44px] min-h-[44px] flex items-center justify-center text-muted mr-1 shrink-0"
          >
            <Icon name={showPassword ? 'eye_off' : 'eye'} size={18} />
          </button>
        )}
      </div>
      {error && <p role="alert" className="text-[12px] text-danger">{error}</p>}
    </div>
  );
}
