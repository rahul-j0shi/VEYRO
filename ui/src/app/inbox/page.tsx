import { backTo, Flash } from '@/components/flash';
import { PageTitle } from '@/components/shell';
import type { Search } from '@/components/filters';
import { ReadyToApply } from '@/components/ready-to-apply';
import { WaitingOnYou } from '@/components/waiting-on-you';

export const metadata = { title: 'Inbox' };

// One place for "what's next": first what waits on you, then the roles ready to apply to.
export default async function Inbox({ searchParams }: { searchParams: Search }) {
  const q = await searchParams;
  const back = backTo('/inbox', q);
  const waiting = await WaitingOnYou({ back });
  return (
    <>
      <PageTitle title="Inbox" sub="What waits on you first, then the roles ready to apply to. Answers go into your profile, so nothing is asked twice." />
      <Flash q={q} />
      {waiting ?? <p className="mb-8 rounded-lg border p-4 text-sm text-muted-foreground" data-testid="nothing-waiting">Nothing needs you right now.</p>}
      <ReadyToApply q={q} />
    </>
  );
}
