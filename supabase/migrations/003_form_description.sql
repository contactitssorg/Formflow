-- Adds an optional description shown at the top of each public form.
alter table public.forms add column if not exists description text not null default '';
