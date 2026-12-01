import type { FieldRow, FieldType, FileOptions, SliderOptions } from './types';

export const FIELD_TYPES: { type: FieldType; label: string }[] = [
  { type: 'text', label: 'Short text' },
  { type: 'textarea', label: 'Long text' },
  { type: 'email', label: 'Email' },
  { type: 'number', label: 'Number' },
  { type: 'select', label: 'Dropdown' },
  { type: 'radio', label: 'Single choice' },
  { type: 'checkbox', label: 'Multiple choice' },
  { type: 'rating', label: 'Star rating' },
  { type: 'slider', label: 'Slider' },
  { type: 'file', label: 'File upload' },
];

export const fieldTypeLabel = (t: FieldType) => FIELD_TYPES.find((f) => f.type === t)?.label ?? t;
export const isChoiceType = (t: FieldType) => t === 'select' || t === 'radio' || t === 'checkbox';

export function defaultOptions(t: FieldType): unknown {
  if (isChoiceType(t)) return ['Option 1', 'Option 2'];
  if (t === 'slider') return { min: 1, max: 10, step: 1 } satisfies SliderOptions;
  if (t === 'file') {
    return { maxSizeMB: 10, allowedExtensions: ['pdf', 'jpg', 'jpeg', 'png', 'webp', 'docx'] } satisfies FileOptions;
  }
  return [];
}

export const getChoices = (f: FieldRow): string[] =>
  Array.isArray(f.options) ? (f.options as unknown[]).map(String) : [];

export function getSlider(f: FieldRow): SliderOptions {
  const o = (f.options ?? {}) as Partial<SliderOptions>;
  return { min: Number(o.min ?? 1), max: Number(o.max ?? 10), step: Number(o.step ?? 1) || 1 };
}

export function getFileOptions(f: FieldRow): FileOptions {
  const o = (f.options ?? {}) as Partial<FileOptions>;
  return {
    maxSizeMB: Number(o.maxSizeMB) || 10,
    allowedExtensions: o.allowedExtensions?.length
      ? o.allowedExtensions.map((e) => e.toLowerCase().replace(/^\./, ''))
      : ['pdf', 'jpg', 'jpeg', 'png', 'webp', 'docx'],
  };
}

export function slugify(s: string): string {
  return s
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60);
}

export const randomSuffix = () => Math.random().toString(36).slice(2, 6);
export const publicUrl = (slug: string) => `${window.location.origin}/f/${slug}`;

export function formatDate(iso: string, withTime = false): string {
  return new Date(iso).toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    ...(withTime ? { hour: '2-digit', minute: '2-digit' } : {}),
  });
}

export function formatBytes(n: number): string {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / 1024 / 1024).toFixed(1)} MB`;
}

export const statusStyles: Record<string, string> = {
  active: 'bg-success/10 text-success',
  draft: 'bg-warning/10 text-warning',
  archived: 'bg-ink-muted/10 text-ink-muted',
};
