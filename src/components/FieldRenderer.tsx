import { Paperclip, Star } from 'lucide-react';
import type { AnswerValue, FieldRow } from '../lib/types';
import { formatBytes, getChoices, getFileOptions, getSlider } from '../lib/utils';

interface Props {
  field: FieldRow;
  value: AnswerValue;
  onChange: (v: AnswerValue) => void;
  error?: string | null;
  color?: string;
  disabled?: boolean;
}

export default function FieldRenderer({ field, value, onChange, error, color = '#147B7E', disabled }: Props) {
  const id = `field-${field.id}`;
  const placeholder = field.placeholder ?? '';
  const choices = getChoices(field);

  let control: JSX.Element;
  switch (field.field_type) {
    case 'text':
    case 'email':
    case 'number':
      control = (
        <input
          id={id}
          className="input"
          type={field.field_type === 'text' ? 'text' : field.field_type}
          inputMode={field.field_type === 'number' ? 'decimal' : undefined}
          placeholder={placeholder}
          disabled={disabled}
          value={(value as string | number | undefined) ?? ''}
          onChange={(e) => onChange(e.target.value)}
        />
      );
      break;
    case 'textarea':
      control = (
        <textarea
          id={id}
          rows={4}
          className="input resize-y"
          placeholder={placeholder}
          disabled={disabled}
          value={(value as string | undefined) ?? ''}
          onChange={(e) => onChange(e.target.value)}
        />
      );
      break;
    case 'select':
      control = (
        <select
          id={id}
          className="input"
          disabled={disabled}
          value={(value as string | undefined) ?? ''}
          onChange={(e) => onChange(e.target.value)}
        >
          <option value="">{placeholder || 'Select an option'}</option>
          {choices.map((c) => (
            <option key={c} value={c}>{c}</option>
          ))}
        </select>
      );
      break;
    case 'radio':
      control = (
        <div className="space-y-2">
          {choices.map((c) => (
            <label key={c} className="flex cursor-pointer items-center gap-2.5 text-sm">
              <input
                type="radio"
                name={id}
                disabled={disabled}
                checked={value === c}
                onChange={() => onChange(c)}
                style={{ accentColor: color }}
                className="h-4 w-4"
              />
              {c}
            </label>
          ))}
        </div>
      );
      break;
    case 'checkbox': {
      const selected = Array.isArray(value) ? (value as string[]) : [];
      control = (
        <div className="space-y-2">
          {choices.map((c) => (
            <label key={c} className="flex cursor-pointer items-center gap-2.5 text-sm">
              <input
                type="checkbox"
                disabled={disabled}
                checked={selected.includes(c)}
                onChange={(e) => onChange(e.target.checked ? [...selected, c] : selected.filter((x) => x !== c))}
                style={{ accentColor: color }}
                className="h-4 w-4 rounded"
              />
              {c}
            </label>
          ))}
        </div>
      );
      break;
    }
    case 'rating': {
      const n = Number(value) || 0;
      control = (
        <div className="flex gap-1" role="radiogroup" aria-label={field.label}>
          {[1, 2, 3, 4, 5].map((i) => (
            <button
              key={i}
              type="button"
              disabled={disabled}
              aria-label={`${i} star${i > 1 ? 's' : ''}`}
              onClick={() => onChange(n === i ? null : i)}
              className="rounded p-0.5"
            >
              <Star
                className="h-8 w-8"
                style={{ color: i <= n ? '#F79009' : '#D0D5DD', fill: i <= n ? '#F79009' : 'transparent' }}
              />
            </button>
          ))}
        </div>
      );
      break;
    }
    case 'slider': {
      const { min, max, step } = getSlider(field);
      const n = value === undefined || value === null || value === '' ? null : Number(value);
      control = (
        <div>
          <input
            id={id}
            type="range"
            min={min}
            max={max}
            step={step}
            disabled={disabled}
            value={n ?? min}
            onChange={(e) => onChange(Number(e.target.value))}
            style={{ accentColor: color }}
            className="w-full"
          />
          <div className="mt-1 flex justify-between text-xs text-ink-muted">
            <span>{min}</span>
            <span className="font-semibold text-ink">{n === null ? 'Not set' : n}</span>
            <span>{max}</span>
          </div>
        </div>
      );
      break;
    }
    case 'file': {
      const { maxSizeMB, allowedExtensions } = getFileOptions(field);
      const file = value instanceof File ? value : null;
      control = (
        <div>
          <label
            htmlFor={id}
            className={`flex cursor-pointer items-center gap-3 rounded-lg border border-dashed border-line bg-page px-4 py-4 text-sm ${
              disabled ? 'opacity-60' : 'hover:border-primary'
            }`}
          >
            <Paperclip className="h-5 w-5 shrink-0 text-ink-muted" />
            <span className="min-w-0 flex-1 truncate">
              {file ? `${file.name} (${formatBytes(file.size)})` : 'Tap to choose a file'}
            </span>
          </label>
          <input
            id={id}
            type="file"
            className="sr-only"
            disabled={disabled}
            accept={allowedExtensions.map((e) => `.${e}`).join(',')}
            onChange={(e) => onChange(e.target.files?.[0] ?? null)}
          />
          <p className="mt-1.5 text-xs text-ink-muted">
            {allowedExtensions.join(', ').toUpperCase()} · max {maxSizeMB} MB
          </p>
        </div>
      );
      break;
    }
    default:
      control = <div />;
  }

  return (
    <div>
      <label htmlFor={id} className="label">
        {field.label}
        {field.required && <span className="ml-0.5 text-danger">*</span>}
      </label>
      {control}
      {error && <p className="mt-1.5 text-xs text-danger">{error}</p>}
    </div>
  );
}
