import type { ButtonHTMLAttributes } from 'react';

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: 'primary' | 'soft' | 'danger';
  size?: 'lg' | 'md';
  fullWidth?: boolean;
}

const VARIANT_CLASSES = {
  primary: 'bg-primary text-white hover:bg-deep',
  soft: 'bg-soft text-primary hover:bg-mint/50',
  danger: 'bg-danger text-white hover:bg-danger/90',
};

export function C11_Button({
  variant = 'primary',
  size = 'lg',
  fullWidth = true,
  className = '',
  children,
  ...rest
}: ButtonProps) {
  const height = size === 'lg' ? 'h-[56px] text-[16px]' : 'h-[48px] text-[14px]';
  return (
    <button
      {...rest}
      className={`${fullWidth ? 'w-full' : ''} ${height} px-4 rounded-xl font-semibold flex items-center justify-center transition-colors active:scale-[0.99] disabled:opacity-50 ${VARIANT_CLASSES[variant]} ${className}`}
    >
      {children}
    </button>
  );
}
