import Link from 'next/link';
import { Button } from '@/components/ui/button';
import { Input, Select } from '@/components/ui/input';
import { localDay } from '@/lib/queries';

type Field =
  | { name: string; type: 'search'; placeholder: string }
  | { name: string; type: 'select'; options: (string | [string, string])[] }
  // two date inputs, <name>_from and <name>_to
  | { name: string; type: 'daterange'; label: string }
  | { name: string; type: 'number'; placeholder: string };

// A plain GET form: filters live in the URL, so every view is linkable.
export function Filters({ fields, values, keep = [] }: { fields: Field[]; values: Record<string, string | undefined>; keep?: string[] }) {
  const names = fields.flatMap((f) => (f.type === 'daterange' ? [`${f.name}_from`, `${f.name}_to`] : [f.name]));
  const kept = keep.filter((k) => values[k]).map((k) => [k, values[k]!]);
  return (
    <form className="mb-4 flex flex-wrap gap-2">
      {keep.filter((k) => values[k]).map((k) => <input key={k} type="hidden" name={k} value={values[k]} />)}
      {fields.map((f) =>
        f.type === 'search' ? (
          <Input key={f.name} name={f.name} aria-label={f.name} placeholder={f.placeholder} defaultValue={values[f.name] ?? ''} className="w-64" />
        ) : f.type === 'number' ? (
          <Input key={f.name} name={f.name} type="number" min={0} max={100} aria-label={f.name} placeholder={f.placeholder} defaultValue={values[f.name] ?? ''} className="w-32" />
        ) : f.type === 'daterange' ? (
          <span key={f.name} className="flex items-center gap-1 text-xs text-muted-foreground">
            {f.label}
            <Input name={`${f.name}_from`} type="date" aria-label={`${f.label} from`} defaultValue={values[`${f.name}_from`] ?? ''} className="w-36" />
            to
            <Input name={`${f.name}_to`} type="date" aria-label={`${f.label} to`} defaultValue={values[`${f.name}_to`] ?? ''} className="w-36" />
          </span>
        ) : (
          <Select key={f.name} name={f.name} aria-label={f.name} defaultValue={values[f.name] ?? ''}
            options={f.options.map((o) => (o === '' ? ['', `${f.name}: any`] : o))} />
        ),
      )}
      <Button type="submit" variant="outline">Filter</Button>
      {names.some((n) => values[n]) && <Link href={`?${new URLSearchParams(kept)}`} className="self-center text-xs text-primary">Clear filters</Link>}
    </form>
  );
}

export type Search = Promise<Record<string, string | undefined>>;

/** ?connector= is the older name of the board filter; links with it still work. */
export function withBoard(q: Awaited<Search>): Awaited<Search> {
  const { connector, ...rest } = q;
  return connector && !rest.board ? { ...rest, board: connector } : rest;
}

const DAY = /^\d{4}-\d{2}-\d{2}$/;
/** Add "<col> between <name>_from and <name>_to" (whole days, either end optional) to a WHERE. */
export function dateRange(where: string[], args: (string | number)[], col: string, q: Record<string, string | undefined>, name: string) {
  const from = q[`${name}_from`];
  const to = q[`${name}_to`];
  if (from && DAY.test(from)) { where.push(`${localDay(col)} >= ?`); args.push(from); }
  if (to && DAY.test(to)) { where.push(`${localDay(col)} <= ?`); args.push(to); }
}
