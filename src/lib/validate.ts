import type { AnswerValue, FieldRow } from './types';
import { getChoices, getFileOptions, getSlider } from './utils';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function isEmptyAnswer(v: AnswerValue): boolean {
  return v === undefined || v === null || v === '' || (Array.isArray(v) && v.length === 0);
}

/** Client-side validation (the server re-validates everything). Returns an error message or null. */
export function validateAnswer(f: FieldRow, v: AnswerValue): string | null {
  if (isEmptyAnswer(v)) return f.required ? 'This field is required' : null;

  switch (f.field_type) {
    case 'email':
      return typeof v === 'string' && EMAIL_RE.test(v.trim()) ? null : 'Enter a valid email address';
    case 'number':
      return Number.isFinite(Number(v)) ? null : 'Enter a valid number';
    case 'select':
    case 'radio':
      return typeof v === 'string' && getChoices(f).includes(v) ? null : 'Choose a valid option';
    case 'checkbox':
      return Array.isArray(v) && v.every((x) => getChoices(f).includes(x)) ? null : 'Choose valid options';
    case 'rating':
      return Number(v) >= 1 && Number(v) <= 5 ? null : 'Choose a rating';
    case 'slider': {
      const { min, max } = getSlider(f);
      return Number(v) >= min && Number(v) <= max ? null : `Choose a value from ${min} to ${max}`;
    }
    case 'file': {
      if (!(v instanceof File)) return 'Choose a file';
      return validateFile(f, v);
    }
    default:
      return null;
  }
}

export function validateFile(f: FieldRow, file: File): string | null {
  const { maxSizeMB, allowedExtensions } = getFileOptions(f);
  const ext = file.name.includes('.') ? file.name.split('.').pop()!.toLowerCase() : '';
  if (!allowedExtensions.includes(ext)) return `Allowed file types: ${allowedExtensions.join(', ')}`;
  if (file.size > maxSizeMB * 1024 * 1024) return `File must be smaller than ${maxSizeMB} MB`;
  if (file.size === 0) return 'File is empty';
  return null;
}
