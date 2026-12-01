-- FormFlow MVP schema, triggers, indexes and RLS

-- ---------------------------------------------------------------- profiles
create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  full_name text,
  email text,
  max_forms integer not null default 15,
  max_submissions integer not null default 1000,
  created_at timestamptz not null default now()
);

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.profiles (id, full_name, email)
  values (new.id, coalesce(new.raw_user_meta_data->>'full_name', ''), new.email)
  on conflict (id) do nothing;
  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- Backfill users that existed before this migration
insert into public.profiles (id, full_name, email)
select id, coalesce(raw_user_meta_data->>'full_name', ''), email from auth.users
on conflict (id) do nothing;

-- ------------------------------------------------------------------- forms
create table public.forms (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  title text not null,
  slug text not null unique,
  status text not null default 'draft' check (status in ('draft', 'active', 'archived')),
  theme_color text default '#147B7E',
  thank_you_message text default 'Thank you! Your response has been recorded.',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

create trigger forms_set_updated_at
  before update on public.forms
  for each row execute function public.set_updated_at();

-- Enforce profiles.max_forms on every insert
create or replace function public.enforce_form_limit()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  current_count integer;
  form_limit integer;
begin
  select max_forms into form_limit from public.profiles where id = new.user_id;
  select count(*) into current_count from public.forms where user_id = new.user_id;
  if form_limit is not null and current_count >= form_limit then
    raise exception 'Form limit reached (% forms allowed)', form_limit;
  end if;
  return new;
end;
$$;

create trigger forms_enforce_limit
  before insert on public.forms
  for each row execute function public.enforce_form_limit();

-- ------------------------------------------------------------- form_fields
create table public.form_fields (
  id uuid primary key default gen_random_uuid(),
  form_id uuid not null references public.forms(id) on delete cascade,
  field_type text not null check (field_type in
    ('text', 'textarea', 'email', 'number', 'select', 'radio', 'checkbox', 'rating', 'slider', 'file')),
  label text not null,
  placeholder text default '',
  required boolean not null default false,
  -- choices: ["A","B"] | slider: {"min":1,"max":10,"step":1} | file: {"maxSizeMB":10,"allowedExtensions":["pdf"]}
  options jsonb not null default '[]'::jsonb,
  position integer not null default 0,
  created_at timestamptz not null default now()
);

-- ------------------------------------------------------------- submissions
create table public.submissions (
  id uuid primary key default gen_random_uuid(),
  form_id uuid not null references public.forms(id) on delete cascade,
  answers jsonb not null default '{}'::jsonb,
  submitted_at timestamptz not null default now()
);

-- ------------------------------------------------------------ file_uploads
create table public.file_uploads (
  id uuid primary key default gen_random_uuid(),
  form_id uuid not null references public.forms(id) on delete cascade,
  submission_id uuid references public.submissions(id) on delete set null,
  field_id uuid not null,
  drive_file_id text not null,
  drive_folder_id text not null,
  original_filename text not null,
  mime_type text not null,
  file_size bigint not null,
  drive_web_view_link text not null,
  created_at timestamptz not null default now()
);

-- ----------------------------------------------------------------- indexes
create index forms_user_id_idx on public.forms (user_id);
create index forms_slug_idx on public.forms (slug);
create index form_fields_form_position_idx on public.form_fields (form_id, position);
create index submissions_form_submitted_idx on public.submissions (form_id, submitted_at);
create index file_uploads_form_submission_idx on public.file_uploads (form_id, submission_id);

-- --------------------------------------------------------------------- RLS
alter table public.profiles enable row level security;
alter table public.forms enable row level security;
alter table public.form_fields enable row level security;
alter table public.submissions enable row level security;
alter table public.file_uploads enable row level security;

-- profiles: read/update own row; only full_name is updatable (column grants below)
create policy profiles_select_own on public.profiles
  for select to authenticated using (id = (select auth.uid()));
create policy profiles_update_own on public.profiles
  for update to authenticated
  using (id = (select auth.uid()))
  with check (id = (select auth.uid()));

revoke all on public.profiles from anon;
revoke insert, update, delete on public.profiles from authenticated;
grant select on public.profiles to authenticated;
grant update (full_name) on public.profiles to authenticated;

-- forms
create policy forms_owner_all on public.forms
  for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));
create policy forms_public_read_active on public.forms
  for select to anon, authenticated using (status = 'active');

-- form_fields
create policy form_fields_owner_all on public.form_fields
  for all to authenticated
  using (exists (select 1 from public.forms f where f.id = form_id and f.user_id = (select auth.uid())))
  with check (exists (select 1 from public.forms f where f.id = form_id and f.user_id = (select auth.uid())));
create policy form_fields_public_read_active on public.form_fields
  for select to anon, authenticated
  using (exists (select 1 from public.forms f where f.id = form_id and f.status = 'active'));

-- submissions: owner only. NO public insert: submit-form Edge Function uses the service role.
create policy submissions_owner_all on public.submissions
  for all to authenticated
  using (exists (select 1 from public.forms f where f.id = form_id and f.user_id = (select auth.uid())))
  with check (exists (select 1 from public.forms f where f.id = form_id and f.user_id = (select auth.uid())));

-- file_uploads: owner only. Rows are created by the upload-file Edge Function.
create policy file_uploads_owner_all on public.file_uploads
  for all to authenticated
  using (exists (select 1 from public.forms f where f.id = form_id and f.user_id = (select auth.uid())))
  with check (exists (select 1 from public.forms f where f.id = form_id and f.user_id = (select auth.uid())));

revoke all on public.submissions from anon;
revoke all on public.file_uploads from anon;
