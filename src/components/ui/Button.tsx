import type { ButtonHTMLAttributes } from 'react';
import { cn } from '../../utils/cn';

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: 'primary' | 'secondary' | 'ghost' | 'danger';
  size?: 'sm' | 'md';
}

export function Button({
  className,
  variant = 'secondary',
  size = 'md',
  type = 'button',
  ...props
}: ButtonProps) {
  return (
    <button
      type={type}
      className={cn(
        'inline-flex items-center justify-center gap-2 rounded-lg font-medium transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 disabled:opacity-50 disabled:pointer-events-none',
        size === 'sm' ? 'h-8 px-3 text-xs' : 'h-9 px-3.5 text-xs',
        variant === 'primary' && 'bg-indigo-600 hover:bg-indigo-500 text-white',
        variant === 'secondary' &&
          'bg-white/[0.06] hover:bg-white/[0.1] border border-white/[0.08] text-zinc-100',
        variant === 'ghost' && 'text-zinc-400 hover:text-zinc-100 hover:bg-white/[0.05]',
        variant === 'danger' &&
          'border border-red-500/30 bg-red-500/10 hover:bg-red-500/15 text-red-300',
        className
      )}
      {...props}
    />
  );
}
