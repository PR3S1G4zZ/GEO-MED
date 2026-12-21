import { useEffect, useState } from 'react';

// Selections are stored as one "a; b; c" string so the API contract (free text, max 2000) is unchanged.
export function splitChoices(value: string): string[] {
  return value.split(';').map((item) => item.trim()).filter(Boolean);
}

interface OptionChecklistProps {
  legend: string;
  idPrefix: string;
  options: readonly string[];
  value: string;
  onChange: (value: string) => void;
  disabled?: boolean;
  otherPlaceholder: string;
}

export function OptionChecklist({
  legend,
  idPrefix,
  options,
  value,
  onChange,
  disabled = false,
  otherPlaceholder,
}: OptionChecklistProps) {
  const selected = splitChoices(value);
  const picked = options.filter((option) => selected.includes(option));
  // Anything outside the list (older free-text fichas) stays editable under "Otro" instead of vanishing.
  const external = selected.filter((item) => !options.includes(item)).join(', ');
  const [other, setOther] = useState(external);
  const [otherOpen, setOtherOpen] = useState(external !== '');

  useEffect(() => {
    setOther((current) => (current.trim().replace(/;/g, ',') === external ? current : external));
  }, [external]);

  const otherChecked = otherOpen || external !== '';
  const emit = (nextPicked: string[], nextOther: string) => {
    const extra = nextOther.trim().replace(/;/g, ',');
    onChange([...nextPicked, ...(extra ? [extra] : [])].join('; '));
  };
  const chip = (checked: boolean) =>
    `inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-xl border px-3.5 text-sm font-semibold transition ${
      checked
        ? 'border-accent bg-accent-soft text-accent'
        : 'border-border-strong bg-surface text-ink-primary hover:bg-muted'
    } ${disabled ? 'cursor-not-allowed opacity-50' : ''}`;

  return (
    <fieldset className="space-y-2" disabled={disabled}>
      <legend className="mb-1.5 block text-sm font-semibold text-ink-primary">{legend}</legend>
      <div className="flex flex-wrap gap-2">
        {options.map((option, index) => {
          const checked = picked.includes(option);
          return (
            <label key={option} htmlFor={`${idPrefix}-${index}`} className={chip(checked)}>
              <input
                id={`${idPrefix}-${index}`}
                type="checkbox"
                checked={checked}
                onChange={(event) =>
                  emit(
                    options.filter((item) => (item === option ? event.target.checked : picked.includes(item))),
                    other
                  )
                }
                className="h-4 w-4 accent-accent"
              />
              <span>{option}</span>
            </label>
          );
        })}
        <label htmlFor={`${idPrefix}-otro`} className={chip(otherChecked)}>
          <input
            id={`${idPrefix}-otro`}
            type="checkbox"
            checked={otherChecked}
            onChange={(event) => {
              setOtherOpen(event.target.checked);
              if (!event.target.checked) {
                setOther('');
                emit(picked, '');
              }
            }}
            className="h-4 w-4 accent-accent"
          />
          <span>Otro</span>
        </label>
      </div>
      {otherChecked && (
        <input
          type="text"
          aria-label={`${legend}: otro`}
          value={other}
          maxLength={500}
          placeholder={otherPlaceholder}
          onChange={(event) => {
            setOther(event.target.value);
            emit(picked, event.target.value);
          }}
          className="min-h-11 w-full rounded-xl border border-border-strong bg-surface px-3 py-2 text-base text-ink-primary placeholder:text-ink-muted focus:border-brand-blue focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-blue/40 md:text-sm"
        />
      )}
    </fieldset>
  );
}
