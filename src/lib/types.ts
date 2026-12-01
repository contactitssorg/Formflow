export type FieldType =
  | 'text' | 'textarea' | 'email' | 'number' | 'select'
  | 'radio' | 'checkbox' | 'rating' | 'slider' | 'file';

export type FormStatus = 'draft' | 'active' | 'archived';

export interface Profile {
  id: string;
  full_name: string | null;
  email: string | null;
  max_forms: number;
  max_submissions: number;
}

export interface FormRow {
  id: string;
  user_id: string;
  title: string;
  description: string | null;
  slug: string;
  status: FormStatus;
  theme_color: string | null;
  thank_you_message: string | null;
  created_at: string;
  updated_at: string;
}

export interface FieldRow {
  id: string;
  form_id: string;
  field_type: FieldType;
  label: string;
  placeholder: string | null;
  required: boolean;
  options: unknown; // string[] | {min,max,step} | {maxSizeMB, allowedExtensions}
  position: number;
}

export interface SubmissionRow {
  id: string;
  form_id: string;
  answers: Record<string, unknown>;
  submitted_at: string;
}

export interface FileUploadRow {
  id: string;
  form_id: string;
  submission_id: string | null;
  field_id: string;
  original_filename: string;
  mime_type: string;
  file_size: number;
  drive_web_view_link: string;
}

export interface SliderOptions { min: number; max: number; step: number }
export interface FileOptions { maxSizeMB: number; allowedExtensions: string[] }

/** Client-side value of a field while filling in a form. */
export type AnswerValue = string | string[] | number | File | null | undefined;
