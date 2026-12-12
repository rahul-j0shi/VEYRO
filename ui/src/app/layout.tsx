import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { Shell } from '@/components/shell';
import { dbExists, DB_PATH } from '@/lib/db';
import './globals.css';

export const metadata: Metadata = { title: 'VEYRO', description: 'Job search engine' };
export const dynamic = 'force-dynamic';

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body>
        <Shell>
          {dbExists() ? children : (
            <div className="rounded-lg border border-dashed p-8 text-sm text-muted-foreground">
              No database at <code className="text-foreground">{DB_PATH}</code>. From the repo root run{' '}
              <code className="text-primary">node bin/veyro.mjs init</code> (and{' '}
              <code className="text-primary">node bin/veyro.mjs import career-ops</code> if you have career-ops data).
            </div>
          )}
        </Shell>
      </body>
    </html>
  );
}
