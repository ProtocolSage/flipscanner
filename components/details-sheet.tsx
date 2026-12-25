'use client';

import type { RefObject } from 'react';
import type { CategoryId } from '@/lib/analysis';
import { Button, FIELD, Sheet } from './ui';

const CATEGORIES: { id: CategoryId; label: string }[] = [
  { id: 'beanie', label: 'Beanie or plush' },
  { id: 'vinyl', label: 'Vinyl' },
  { id: 'cards', label: 'Cards' },
  { id: 'toys', label: 'Toys and games' },
  { id: 'books', label: 'Books and comics' },
  { id: 'electronics', label: 'Electronics' },
  { id: 'clothing', label: 'Clothing' },
  { id: 'other', label: 'Something else' },
];
const CONDITIONS = ['Mint', 'Near mint', 'Very good', 'Good', 'Fair', 'Poor'];

export interface Details {
  category: CategoryId | '';
  condition: string;
  note: string;
}
export const EMPTY_DETAILS: Details = { category: '', condition: '', note: '' };

function Chips<T extends string>({ label, options, value, onChange }: {
  label: string;
  options: { id: T; label: string }[];
  value: T | '';
  onChange: (v: T | '') => void;
}) {
  return (
    <fieldset>
      <legend className="mb-2 font-semibold">{label}</legend>
      <div className="flex flex-wrap gap-2">
        {options.map((o) => (
          <button
            key={o.id}
            type="button"
            aria-pressed={value === o.id}
            onClick={() => onChange(value === o.id ? '' : o.id)}
            className="min-h-11 rounded-full bg-raised px-4 text-[15px] font-medium aria-pressed:bg-text aria-pressed:text-ground"
          >
            {o.label}
          </button>
        ))}
      </div>
    </fieldset>
  );
}

export function DetailsSheet({ dialogRef, details, onChange }: {
  dialogRef: RefObject<HTMLDialogElement | null>;
  details: Details;
  onChange: (d: Details) => void;
}) {
  return (
    <Sheet dialogRef={dialogRef} title="What the photos miss">
      <div className="space-y-5">
        <Chips label="Type" options={CATEGORIES} value={details.category} onChange={(category) => onChange({ ...details, category })} />
        <Chips label="Condition" options={CONDITIONS.map((c) => ({ id: c, label: c }))} value={details.condition} onChange={(condition) => onChange({ ...details, condition })} />
        <label className="block font-semibold">
          Note
          <input
            value={details.note}
            maxLength={300}
            placeholder="Plays clean, sleeve is split"
            onChange={(e) => onChange({ ...details, note: e.target.value })}
            className={`${FIELD} mt-2 font-normal`}
          />
        </label>
        <Button variant="solid" className="w-full" onClick={() => dialogRef.current?.close()}>Done</Button>
      </div>
    </Sheet>
  );
}
