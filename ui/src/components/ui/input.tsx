import type { InputHTMLAttributes, SelectHTMLAttributes } from 'react';
import { cn } from '@/lib/utils';

const field = 'h-9 rounded-md border border-input bg-background px-3 text-sm placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring';

export function Input({ className, ...p }: InputHTMLAttributes<HTMLInputElement>) {
  return <input className={cn(field, className)} {...p} />;
}

export function Select({ className, options, ...p }: SelectHTMLAttributes<HTMLSelectElement> & { options: (string | [string, string])[] }) {
  return (
    <select className={cn(field, 'pr-8', className)} {...p}>
      {options.map((o) => {
        const [value, label] = Array.isArray(o) ? o : [o, o || 'all'];
        return <option key={value} value={value}>{label}</option>;
      })}
    </select>
  );
}
