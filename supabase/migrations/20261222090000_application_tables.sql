-- Amounts are whole paise. Composite foreign keys bind every reference to its owner/year.
-- Tables remain inaccessible until the next migration installs policies and explicit grants.
create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  display_name text check (char_length(display_name) between 1 and 100),
  locale text not null default 'en' check (locale in ('en', 'hi')),
  timezone text not null default 'Asia/Kolkata',
  pan_ciphertext bytea,
  pan_last4 char(4),
  pan_key_version text,
  email_reminders_enabled boolean not null default false,
  account_status text not null default 'active' check (account_status in ('active', 'deleting')),
  deletion_requested_at timestamptz,
  purge_after timestamptz,
  updated_at timestamptz not null default now(),
  constraint profile_pan_envelope check (
    (pan_ciphertext is null and pan_last4 is null and pan_key_version is null)
    or (pan_ciphertext is not null and octet_length(pan_ciphertext) >= 32
      and pan_last4 is not null and pan_last4 ~ '^[0-9]{3}[A-Z]$'
      and pan_key_version is not null and char_length(pan_key_version) > 0)
  ),
  constraint profile_purge_window check (
    (deletion_requested_at is null and purge_after is null)
    or (deletion_requested_at is not null and purge_after is not null
      and purge_after between deletion_requested_at and deletion_requested_at + interval '24 hours')
  )
);
alter table public.profiles enable row level security;

create table public.tax_years (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  label text not null check (label = '2026-27'),
  starts_on date not null check (starts_on = date '2026-04-01'),
  ends_on date not null check (ends_on = date '2027-03-31'),
  regime text not null check (regime in ('old', 'new', 'unsure')),
  regime_confirmed_at timestamptz,
  regime_revision integer not null default 1 check (regime_revision > 0),
  ruleset_version text not null check (char_length(ruleset_version) between 1 and 100),
  submission_deadline_at timestamptz,
  deadline_timezone text,
  content_revision bigint not null default 1 check (content_revision > 0),
  updated_at timestamptz not null default now(),
  unique (user_id, label),
  unique (id, user_id),
  check ((regime = 'unsure' and regime_confirmed_at is null)
    or (regime in ('old', 'new') and regime_confirmed_at is not null)),
  check ((submission_deadline_at is null) = (deadline_timezone is null))
);
alter table public.tax_years enable row level security;

create table public.landlords (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  tax_year_id uuid not null,
  name text not null check (char_length(name) between 1 and 200),
  address jsonb not null default '{}'::jsonb check (jsonb_typeof(address) = 'object'),
  relationship text check (char_length(relationship) between 1 and 100),
  pan_ciphertext bytea,
  pan_last4 char(4),
  pan_key_version text,
  revision integer not null default 1 check (revision > 0),
  updated_at timestamptz not null default now(),
  unique (id, user_id, tax_year_id),
  foreign key (tax_year_id, user_id) references public.tax_years(id, user_id) on delete cascade,
  check ((pan_ciphertext is null and pan_last4 is null and pan_key_version is null)
    or (pan_ciphertext is not null and octet_length(pan_ciphertext) >= 32
      and pan_last4 is not null and pan_last4 ~ '^[0-9]{3}[A-Z]$'
      and pan_key_version is not null and char_length(pan_key_version) > 0))
);
alter table public.landlords enable row level security;

create table public.declarations (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  tax_year_id uuid not null,
  category text not null check (category in ('hra', 'section_123', 'section_126', 'home_loan_interest', 'lta', 'employer_nps')),
  label text not null check (char_length(label) between 1 and 120),
  declared_amount_paise bigint check (declared_amount_paise >= 0),
  period_start date,
  period_end date,
  landlord_id uuid,
  details jsonb not null default '{}'::jsonb check (jsonb_typeof(details) = 'object'),
  lender_pan_ciphertext bytea,
  lender_pan_last4 char(4),
  lender_pan_key_version text,
  evidence_document_ids uuid[] not null default '{}',
  status text not null default 'draft' check (status in ('draft', 'confirmed', 'not_applicable')),
  confirmed_at timestamptz,
  revision integer not null default 1 check (revision > 0),
  updated_at timestamptz not null default now(),
  unique (id, user_id, tax_year_id),
  foreign key (tax_year_id, user_id) references public.tax_years(id, user_id) on delete cascade,
  foreign key (landlord_id, user_id, tax_year_id) references public.landlords(id, user_id, tax_year_id),
  check (period_start is null or period_end is null or period_end >= period_start),
  check (landlord_id is null or category = 'hra'),
  check ((status = 'confirmed') = (confirmed_at is not null)),
  check ((lender_pan_ciphertext is null and lender_pan_last4 is null and lender_pan_key_version is null)
    or (lender_pan_ciphertext is not null and octet_length(lender_pan_ciphertext) >= 32
      and lender_pan_last4 is not null and lender_pan_last4 ~ '^[0-9]{3}[A-Z]$'
      and lender_pan_key_version is not null and char_length(lender_pan_key_version) > 0))
);
alter table public.declarations enable row level security;

create table public.documents (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  tax_year_id uuid not null,
  kind text not null check (kind in ('supporting_proof', 'form_130', 'ais', 'form_168', 'form_16', 'form_26as', 'rent_receipt', 'form_124_summary', 'proof_zip', 'data_export')),
  origin text not null check (origin in ('uploaded', 'generated')),
  display_name text not null check (char_length(display_name) between 1 and 120),
  storage_bucket text not null default 'documents' check (storage_bucket = 'documents'),
  storage_path text not null,
  mime_type text not null,
  size_bytes bigint not null check (size_bytes >= 0),
  page_count integer check (page_count > 0),
  content_digest text not null check (char_length(content_digest) between 1 and 200),
  file_envelope jsonb not null check (jsonb_typeof(file_envelope) = 'object'),
  income_period_start date,
  income_period_end date,
  classification_confirmed_at timestamptz,
  status text not null default 'uploading' check (status in ('uploading', 'awaiting_consent', 'extracting', 'needs_review', 'ready', 'failed', 'deleting')),
  extraction_method text check (extraction_method in ('pdf_text', 'local_ocr', 'manual', 'generated')),
  ai_consent jsonb check (jsonb_typeof(ai_consent) = 'object'),
  extraction_model text,
  extraction_schema_version text,
  prompt_version text,
  revision integer not null default 1 check (revision > 0),
  error_code text,
  expires_at timestamptz,
  updated_at timestamptz not null default now(),
  unique (id, user_id, tax_year_id),
  unique (storage_bucket, storage_path),
  foreign key (tax_year_id, user_id) references public.tax_years(id, user_id) on delete cascade,
  check (storage_path like user_id::text || '/' || tax_year_id::text || '/%'
    and storage_path not like '%..%' and storage_path not like '%//%'),
  check (income_period_start is null or income_period_end is null or income_period_end >= income_period_start),
  check (origin <> 'uploaded' or (mime_type in ('application/pdf', 'image/jpeg', 'image/png')
    and size_bytes <= 10485760 and (page_count is null or page_count <= 30)
    and kind not in ('rent_receipt', 'form_124_summary', 'proof_zip', 'data_export')))
);
alter table public.documents enable row level security;

create table public.extracted_fields (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  tax_year_id uuid not null,
  logical_field_id uuid not null default gen_random_uuid(),
  revision integer not null default 1 check (revision > 0),
  supersedes_id uuid,
  superseded_at timestamptz,
  document_id uuid,
  declaration_id uuid,
  landlord_id uuid,
  field_key text not null check (field_key ~ '^[a-z][a-z0-9_.]{0,99}$'),
  source_kind text not null check (source_kind in ('manual', 'pdf_text', 'ocr_ai')),
  source_revision integer not null check (source_revision > 0),
  source_location jsonb check (jsonb_typeof(source_location) = 'object'),
  value_type text not null check (value_type in ('amount_paise', 'text', 'date', 'boolean', 'integer', 'pan')),
  suggested_amount_paise bigint check (suggested_amount_paise >= 0),
  confirmed_amount_paise bigint check (confirmed_amount_paise >= 0),
  suggested_value jsonb,
  confirmed_value jsonb,
  confidence text check (confidence in ('high', 'medium', 'low', 'unknown')),
  review_status text not null default 'pending' check (review_status in ('pending', 'confirmed', 'rejected')),
  confirmed_at timestamptz,
  confirmed_by uuid references public.profiles(id),
  invalidated_at timestamptz,
  updated_at timestamptz not null default now(),
  unique (id, user_id, tax_year_id),
  unique (user_id, tax_year_id, logical_field_id, revision),
  foreign key (tax_year_id, user_id) references public.tax_years(id, user_id) on delete cascade,
  foreign key (supersedes_id, user_id, tax_year_id) references public.extracted_fields(id, user_id, tax_year_id),
  foreign key (document_id, user_id, tax_year_id) references public.documents(id, user_id, tax_year_id) on delete cascade,
  foreign key (declaration_id, user_id, tax_year_id) references public.declarations(id, user_id, tax_year_id) on delete cascade,
  foreign key (landlord_id, user_id, tax_year_id) references public.landlords(id, user_id, tax_year_id),
  check ((value_type = 'amount_paise' and suggested_value is null and confirmed_value is null)
    or (value_type <> 'amount_paise' and suggested_amount_paise is null and confirmed_amount_paise is null)),
  check ((review_status = 'confirmed' and confirmed_at is not null and confirmed_by is not null and confirmed_by = user_id
      and ((value_type = 'amount_paise' and confirmed_amount_paise is not null)
        or (value_type <> 'amount_paise' and confirmed_value is not null)))
    or (review_status <> 'confirmed' and confirmed_at is null and confirmed_by is null
      and confirmed_value is null and confirmed_amount_paise is null))
);
alter table public.extracted_fields enable row level security;
create unique index one_current_field_revision on public.extracted_fields(user_id, tax_year_id, logical_field_id)
  where superseded_at is null;

create table public.rule_runs (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  tax_year_id uuid not null,
  ruleset_version text not null,
  ruleset_digest text not null,
  engine_version text not null,
  input_revision bigint not null check (input_revision > 0),
  regime text not null check (regime in ('old', 'new')),
  confirmed_field_refs jsonb not null default '[]'::jsonb check (jsonb_typeof(confirmed_field_refs) = 'array'),
  status text not null default 'queued' check (status in ('queued', 'running', 'completed', 'failed', 'stale')),
  idempotency_key text not null,
  started_at timestamptz,
  finished_at timestamptz,
  error_code text,
  updated_at timestamptz not null default now(),
  unique (id, user_id, tax_year_id),
  unique (user_id, tax_year_id, idempotency_key),
  foreign key (tax_year_id, user_id) references public.tax_years(id, user_id) on delete cascade,
  check (started_at is null or finished_at is null or finished_at >= started_at)
);
alter table public.rule_runs enable row level security;

create table public.findings (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  tax_year_id uuid not null,
  rule_run_id uuid not null,
  rule_id text not null,
  subject_key text not null,
  declaration_id uuid,
  document_id uuid,
  outcome text not null check (outcome in ('pass', 'gap', 'needs_information', 'needs_review', 'not_applicable')),
  severity text not null check (severity in ('info', 'warning', 'error')),
  message text not null,
  fix text not null,
  source_url text not null check (source_url ~ '^https://([a-z0-9-]+\.)*(incometaxindia\.gov\.in|incometax\.gov\.in)/'),
  source_reference text not null,
  observed_amount_paise bigint check (observed_amount_paise >= 0),
  limit_amount_paise bigint check (limit_amount_paise >= 0),
  difference_amount_paise bigint,
  evidence_refs jsonb not null default '[]'::jsonb check (jsonb_typeof(evidence_refs) = 'array'),
  unique (id, user_id, tax_year_id),
  unique (rule_run_id, rule_id, subject_key),
  foreign key (tax_year_id, user_id) references public.tax_years(id, user_id) on delete cascade,
  foreign key (rule_run_id, user_id, tax_year_id) references public.rule_runs(id, user_id, tax_year_id) on delete cascade,
  foreign key (declaration_id, user_id, tax_year_id) references public.declarations(id, user_id, tax_year_id),
  foreign key (document_id, user_id, tax_year_id) references public.documents(id, user_id, tax_year_id)
);
alter table public.findings enable row level security;

create table public.reconciliations (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  tax_year_id uuid not null,
  comparison_group_id uuid not null default gen_random_uuid(),
  matcher_version text not null,
  input_revision bigint not null check (input_revision > 0),
  document_ids uuid[] not null default '{}',
  confirmed_field_ids uuid[] not null default '{}',
  employer_tan text check (employer_tan ~ '^[A-Z]{4}[0-9]{5}[A-Z]$'),
  period_start date not null,
  period_end date not null check (period_end >= period_start),
  metric text not null check (metric in ('gross_salary', 'taxable_salary', 'tds_deducted', 'tds_deposited')),
  certificate_amount_paise bigint check (certificate_amount_paise >= 0),
  ais_amount_paise bigint check (ais_amount_paise >= 0),
  statement_amount_paise bigint check (statement_amount_paise >= 0),
  ais_difference_paise bigint,
  statement_difference_paise bigint,
  status text not null check (status in ('matched', 'mismatch', 'missing_source', 'needs_review', 'stale')),
  user_explanation text check (char_length(user_explanation) <= 1000),
  updated_at timestamptz not null default now(),
  unique (id, user_id, tax_year_id),
  foreign key (tax_year_id, user_id) references public.tax_years(id, user_id) on delete cascade
);
alter table public.reconciliations enable row level security;

create table public.reminders (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  tax_year_id uuid not null,
  declaration_id uuid,
  finding_id uuid,
  channel text not null check (channel in ('email', 'ics')),
  title text not null check (title in ('Submit investment proofs', 'Review missing proofs', 'Review tax documents')),
  scheduled_at timestamptz not null,
  timezone text not null default 'Asia/Kolkata',
  consented_at timestamptz,
  status text not null default 'scheduled' check (status in ('scheduled', 'sending', 'sent', 'exported', 'cancelled', 'failed')),
  delivery_key text not null unique,
  attempt_count integer not null default 0 check (attempt_count >= 0),
  sent_at timestamptz,
  cancelled_at timestamptz,
  ics_uid text,
  ics_sequence integer not null default 0 check (ics_sequence >= 0),
  error_code text,
  updated_at timestamptz not null default now(),
  unique (id, user_id, tax_year_id),
  foreign key (tax_year_id, user_id) references public.tax_years(id, user_id) on delete cascade,
  foreign key (declaration_id, user_id, tax_year_id) references public.declarations(id, user_id, tax_year_id),
  foreign key (finding_id, user_id, tax_year_id) references public.findings(id, user_id, tax_year_id),
  check (channel <> 'email' or consented_at is not null)
);
alter table public.reminders enable row level security;

create table public.audit_log (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  tax_year_id uuid,
  actor_type text not null check (actor_type in ('user', 'worker', 'system')),
  actor_user_id uuid references public.profiles(id),
  event_type text not null check (event_type in ('consent_granted', 'consent_revoked', 'field_confirmed', 'rules_executed', 'export_requested', 'deletion_requested', 'onboarding_completed')),
  entity_type text not null check (entity_type in ('profile', 'tax_year', 'declaration', 'landlord', 'document', 'extracted_field', 'rule_run', 'finding', 'reconciliation', 'reminder')),
  entity_id uuid,
  request_id uuid not null default gen_random_uuid(),
  metadata jsonb not null default '{}'::jsonb check (jsonb_typeof(metadata) = 'object'),
  foreign key (tax_year_id, user_id) references public.tax_years(id, user_id) on delete cascade,
  check ((actor_type = 'user' and actor_user_id is not null and actor_user_id = user_id)
    or (actor_type in ('worker', 'system') and actor_user_id is null))
);
alter table public.audit_log enable row level security;

-- Revoke implicit/default access even on installations with automatic grants enabled.
revoke all on table public.profiles, public.tax_years, public.landlords, public.declarations,
  public.documents, public.extracted_fields, public.rule_runs, public.findings,
  public.reconciliations, public.reminders, public.audit_log from public, anon, authenticated;

create index declarations_owner_year on public.declarations(user_id, tax_year_id);
create index landlords_owner_year on public.landlords(user_id, tax_year_id);
create index documents_owner_year on public.documents(user_id, tax_year_id);
create index extracted_fields_owner_year on public.extracted_fields(user_id, tax_year_id);
create index rule_runs_owner_year on public.rule_runs(user_id, tax_year_id);
create index findings_owner_year on public.findings(user_id, tax_year_id);
create index findings_run on public.findings(rule_run_id);
create index reconciliations_owner_year on public.reconciliations(user_id, tax_year_id);
create index reminders_owner_year on public.reminders(user_id, tax_year_id);
create index reminders_pending_schedule on public.reminders(scheduled_at) where status = 'scheduled';
create index audit_log_owner_year on public.audit_log(user_id, tax_year_id);
