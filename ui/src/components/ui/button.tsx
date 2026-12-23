'use client';

import { useEffect, useState, type ButtonHTMLAttributes, type MouseEvent } from 'react';
import { useFormStatus } from 'react-dom';
import type { VariantProps } from 'class-variance-authority';
import { LoaderCircle } from 'lucide-react';
import { cn } from '@/lib/utils';
import { buttonVariants } from './button-variants';

type Props = ButtonHTMLAttributes<HTMLButtonElement> & VariantProps<typeof buttonVariants> & {
  /** For a step that can't be undone: the first press shows this text, the second one does it. */
  confirm?: string;
};

// While its form is being saved a button spins and can't be pressed again.
export function Button({ className, variant, size, confirm, children, disabled, onClick, ...props }: Props) {
  const { pending } = useFormStatus();
  const [armed, setArmed] = useState(false);
  useEffect(() => {
    if (!armed) return;
    const t = setTimeout(() => setArmed(false), 6000);
    return () => clearTimeout(t);
  }, [armed]);
  const press = (e: MouseEvent<HTMLButtonElement>) => {
    if (confirm && !armed) {
      e.preventDefault();
      setArmed(true);
      return;
    }
    onClick?.(e);
  };
  return (
    <button className={cn(buttonVariants({ variant: armed ? 'destructive' : variant, size }), className)} disabled={disabled || pending} aria-busy={pending || undefined} onClick={press} {...props}>
      {pending && <LoaderCircle className="size-3.5 animate-spin" aria-hidden />}
      {armed ? confirm : children}
    </button>
  );
}
