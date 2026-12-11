import React from 'react';

type ButtonVariant = 'primary' | 'secondary' | 'outline' | 'ghost' | 'danger';
type ButtonSize = 'sm' | 'md' | 'lg';

interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  loading?: boolean;
}

const VARIANT_STYLES: Record<ButtonVariant, string> = {
  primary: 'bg-[#0095FF] text-white hover:bg-[#0066FF] border border-transparent',
  secondary: 'bg-[#0066FF] text-white hover:bg-[#0052CC] border border-transparent',
  outline: 'bg-white text-[#1E293B] border border-surface-border hover:bg-[#EFF8FF] hover:border-[#0095FF] hover:text-[#0066FF]',
  ghost: 'bg-transparent text-ink hover:bg-[#EFF8FF] border border-transparent',
  danger: 'bg-[#DC2626] text-white hover:bg-red-700 border border-transparent',
};

const SIZE_STYLES: Record<ButtonSize, string> = {
  sm: 'px-3 py-1.5 text-xs',
  md: 'px-4 py-2 text-sm',
  lg: 'px-5 py-2.5 text-base',
};

export function Button({
  variant = 'primary',
  size = 'md',
  loading = false,
  disabled,
  className = '',
  children,
  ...rest
}: ButtonProps) {
  return (
    <button
      disabled={disabled || loading}
      className={`inline-flex items-center justify-center gap-2 rounded-md font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-50 ${VARIANT_STYLES[variant]} ${SIZE_STYLES[size]} ${className}`}
      {...rest}
    >
      {children}
    </button>
  );
}
