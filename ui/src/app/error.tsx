'use client';

import { Button } from '@/components/ui/button';

export default function ErrorPage({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <div role="alert" className="mx-auto mt-16 max-w-lg rounded-lg border border-destructive/50 bg-destructive/10 p-6 text-sm">
      <h1 className="mb-2 text-lg font-semibold">This page couldn&apos;t load</h1>
      <p className="mb-4 text-muted-foreground">{error.message || 'Something went wrong while reading VEYRO’s data.'}</p>
      <p className="mb-4 text-muted-foreground">Nothing was changed. If it keeps happening, run <code>node bin/veyro.mjs doctor</code> in a terminal; it says what is missing.</p>
      <Button type="button" size="sm" onClick={reset}>Try again</Button>
    </div>
  );
}
