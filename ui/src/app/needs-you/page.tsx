import { redirect } from 'next/navigation';
import type { Search } from '@/components/filters';

// Needs you and Queue are one page now: the Inbox.
export default async function NeedsYou({ searchParams }: { searchParams: Search }) {
  const q = new URLSearchParams(Object.entries(await searchParams).filter(([, v]) => v) as [string, string][]);
  redirect(`/inbox${q.size ? `?${q}` : ''}`);
}
