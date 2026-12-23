import Link from 'next/link';

export const metadata = { title: 'Not found' };

export default function NotFound() {
  return (
    <div className="mx-auto mt-16 max-w-lg rounded-lg border border-dashed p-6 text-sm text-muted-foreground">
      <h1 className="mb-2 text-lg font-semibold text-foreground">Nothing here</h1>
      This page or record doesn&apos;t exist (any more). Back to the <Link href="/" className="text-primary">Dashboard</Link>.
    </div>
  );
}
