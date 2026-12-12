import { Button } from '@/components/ui/button';
import { Input, Select } from '@/components/ui/input';

type Field =
  | { name: string; type: 'search'; placeholder: string }
  | { name: string; type: 'select'; options: (string | [string, string])[] };

// A plain GET form: filters live in the URL, so every view is linkable.
export function Filters({ fields, values, keep = [] }: { fields: Field[]; values: Record<string, string | undefined>; keep?: string[] }) {
  return (
    <form className="mb-4 flex flex-wrap gap-2">
      {keep.filter((k) => values[k]).map((k) => <input key={k} type="hidden" name={k} value={values[k]} />)}
      {fields.map((f) =>
        f.type === 'search' ? (
          <Input key={f.name} name={f.name} aria-label={f.name} placeholder={f.placeholder} defaultValue={values[f.name] ?? ''} className="w-64" />
        ) : (
          <Select key={f.name} name={f.name} aria-label={f.name} defaultValue={values[f.name] ?? ''}
            options={f.options.map((o) => (o === '' ? ['', `${f.name}: all`] : o))} />
        ),
      )}
      <Button type="submit" variant="outline">Filter</Button>
    </form>
  );
}

export type Search = Promise<Record<string, string | undefined>>;
