-- Only session-authenticated owners receive Data API privileges.
-- This build follows the requested owner CRUD policy for all eleven tables,
-- including result/audit tables. No client UI for those writes is shipped here.
grant usage on schema public to authenticated;
grant select, insert, update, delete on table public.profiles, public.tax_years,
  public.landlords, public.declarations, public.documents, public.extracted_fields,
  public.rule_runs, public.findings, public.reconciliations, public.reminders,
  public.audit_log to authenticated;

create policy profiles_owner on public.profiles for all to authenticated
  using ((select auth.uid()) = id and account_status = 'active')
  with check ((select auth.uid()) = id);

do $$
declare table_name text;
begin
  foreach table_name in array array['tax_years', 'landlords', 'declarations', 'documents',
    'extracted_fields', 'rule_runs', 'findings', 'reconciliations', 'reminders', 'audit_log']
  loop
    execute format(
      'create policy owner_access on public.%I for all to authenticated
        using ((select auth.uid()) = user_id and exists
          (select 1 from public.profiles where id = (select auth.uid()) and account_status = ''active''))
        with check ((select auth.uid()) = user_id and exists
          (select 1 from public.profiles where id = (select auth.uid()) and account_status = ''active''))',
      table_name);
  end loop;
end $$;

create schema if not exists proofready_private;
revoke all on schema proofready_private from public, anon;
grant usage on schema proofready_private to authenticated;

create function proofready_private.touch_row() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.id is distinct from old.id or new.created_at is distinct from old.created_at then
    raise exception 'immutable_record_identity' using errcode = '23514';
  end if;
  if tg_table_name <> 'profiles' then
    if new.user_id is distinct from old.user_id then
      raise exception 'immutable_record_owner' using errcode = '23514';
    end if;
  end if;
  if tg_table_name not in ('profiles', 'tax_years') then
    if new.tax_year_id is distinct from old.tax_year_id then
      raise exception 'immutable_record_workspace' using errcode = '23514';
    end if;
  end if;
  if new is not distinct from old then return old; end if;
  new.updated_at = now();
  if tg_table_name in ('landlords', 'declarations', 'documents') then
    new.revision = old.revision + 1;
  end if;
  if tg_table_name = 'tax_years' then
    new.content_revision = old.content_revision + 1;
    if new.regime is distinct from old.regime or new.regime_confirmed_at is distinct from old.regime_confirmed_at then
      new.regime_revision = old.regime_revision + 1;
    end if;
  end if;
  return new;
end $$;

do $$
declare table_name text;
begin
  foreach table_name in array array['profiles', 'tax_years', 'landlords', 'declarations',
    'documents', 'extracted_fields', 'rule_runs', 'reconciliations', 'reminders']
  loop
    execute format('create trigger touch_row before update on public.%I
      for each row execute function proofready_private.touch_row()', table_name);
  end loop;
end $$;

create function proofready_private.keys_allowed(value jsonb, allowed text[]) returns boolean
language sql immutable set search_path = '' as $$
  select jsonb_typeof(value) = 'object' and not exists
    (select 1 from jsonb_object_keys(value) as key where not (key = any(allowed)));
$$;

alter table public.landlords add constraint address_keys check (
  proofready_private.keys_allowed(address, array['line1', 'line2', 'city', 'district', 'state', 'postal_code', 'country']));
alter table public.declarations add constraint declaration_detail_keys check (
  proofready_private.keys_allowed(details, array['city', 'employer_type', 'payment_mode', 'relationship',
    'coverage_start', 'coverage_end', 'completion_date', 'borrowing_date', 'property_use',
    'investment_category', 'beneficiary', 'senior_citizen', 'uninsured', 'journey_start', 'journey_end',
    'transport_mode', 'destination', 'traveller_relationship', 'dependency_status', 'children_count',
    'previous_journeys', 'carryover']));
alter table public.audit_log add constraint audit_metadata_keys check (
  proofready_private.keys_allowed(metadata, array['code', 'revision', 'count', 'notice_version', 'regime']));
alter table public.documents add constraint file_envelope_keys check (
  proofready_private.keys_allowed(file_envelope, array['version', 'algorithm', 'nonce', 'tag',
    'wrapped_key', 'wrapping_key_version', 'wrapping_algorithm', 'wrapping_nonce', 'wrapping_tag'])
  and file_envelope ?& array['version', 'algorithm', 'nonce', 'tag', 'wrapped_key', 'wrapping_key_version']);
alter table public.documents add constraint consent_keys check (ai_consent is null or
  proofready_private.keys_allowed(ai_consent, array['notice_version', 'document_revision',
    'text_digest', 'granted_at', 'revoked_at']));
alter table public.extracted_fields add constraint source_location_keys check (source_location is null or
  proofready_private.keys_allowed(source_location, array['page', 'start', 'end', 'bounding_box', 'manual_path']));

create function proofready_private.valid_field_value(kind text, value jsonb) returns boolean
language plpgsql immutable set search_path = '' as $$
begin
  if value is null then return true; end if;
  case kind
    when 'text' then return jsonb_typeof(value) = 'string'
      and char_length(value #>> '{}') <= 2000 and (value #>> '{}') !~* '[A-Z]{5}[0-9]{4}[A-Z]';
    when 'boolean' then return jsonb_typeof(value) = 'boolean';
    when 'integer' then return jsonb_typeof(value) = 'number' and (value #>> '{}') ~ '^-?[0-9]+$';
    when 'date' then
      if jsonb_typeof(value) <> 'string' or (value #>> '{}') !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' then return false; end if;
      perform (value #>> '{}')::date;
      return true;
    when 'pan' then return proofready_private.keys_allowed(value,
      array['version', 'algorithm', 'ciphertext', 'nonce', 'tag', 'key_version', 'last4'])
      and value ?& array['version', 'algorithm', 'ciphertext', 'nonce', 'tag', 'key_version', 'last4']
      and value->>'algorithm' = 'AES-256-GCM' and value->>'last4' ~ '^[0-9]{3}[A-Z]$'
      and char_length(value->>'ciphertext') > 0 and char_length(value->>'key_version') > 0
      and char_length(value->>'nonce') > 0 and char_length(value->>'tag') > 0;
    else return false;
  end case;
exception when others then return false;
end $$;
alter table public.extracted_fields add constraint typed_field_values check (
  value_type = 'amount_paise' or (proofready_private.valid_field_value(value_type, suggested_value)
    and proofready_private.valid_field_value(value_type, confirmed_value)));

-- Validate references embedded in lists, which ordinary foreign keys cannot protect.
create function proofready_private.validate_reference_lists() returns trigger
language plpgsql set search_path = '' as $$
declare document_ids uuid[] := '{}'; field_ids uuid[] := '{}'; ref jsonb;
  refs jsonb := '[]'::jsonb; referenced_id uuid;
begin
  if tg_table_name = 'declarations' then document_ids := new.evidence_document_ids;
  elsif tg_table_name = 'reconciliations' then
    document_ids := new.document_ids; field_ids := new.confirmed_field_ids;
  elsif tg_table_name = 'rule_runs' then refs := new.confirmed_field_refs;
  elsif tg_table_name = 'findings' then refs := new.evidence_refs;
  end if;
  foreach referenced_id in array document_ids loop
    if referenced_id is null or not exists (select 1 from public.documents
      where id = referenced_id and user_id = new.user_id and tax_year_id = new.tax_year_id) then
      raise exception 'invalid_document_reference' using errcode = '23514';
    end if;
  end loop;
  foreach referenced_id in array field_ids loop
    if referenced_id is null or not exists (select 1 from public.extracted_fields
      where id = referenced_id and user_id = new.user_id and tax_year_id = new.tax_year_id
      and review_status = 'confirmed' and invalidated_at is null and superseded_at is null) then
      raise exception 'invalid_confirmed_field_reference' using errcode = '23514';
    end if;
  end loop;
  for ref in select value from jsonb_array_elements(refs) loop
    if not proofready_private.keys_allowed(ref, array['field_id', 'document_id', 'revision'])
      or not (ref ? 'revision') or ((ref ? 'field_id') = (ref ? 'document_id')) then
      raise exception 'invalid_evidence_reference' using errcode = '23514';
    end if;
    if ref ? 'field_id' then
      if not exists (select 1 from public.extracted_fields where id = (ref->>'field_id')::uuid
        and user_id = new.user_id and tax_year_id = new.tax_year_id and revision = (ref->>'revision')::integer
        and review_status = 'confirmed') then
        raise exception 'invalid_evidence_reference' using errcode = '23514';
      end if;
    elsif tg_table_name = 'rule_runs' or not exists (select 1 from public.documents
      where id = (ref->>'document_id')::uuid and user_id = new.user_id and tax_year_id = new.tax_year_id
        and revision = (ref->>'revision')::integer) then
      raise exception 'invalid_evidence_reference' using errcode = '23514';
    end if;
  end loop;
  return new;
exception when invalid_text_representation then
  raise exception 'invalid_evidence_reference' using errcode = '23514';
end $$;

create trigger declaration_reference_lists before insert or update on public.declarations
  for each row execute function proofready_private.validate_reference_lists();
create trigger reconciliation_reference_lists before insert or update on public.reconciliations
  for each row execute function proofready_private.validate_reference_lists();
create trigger run_reference_lists before insert or update on public.rule_runs
  for each row execute function proofready_private.validate_reference_lists();
create trigger finding_reference_lists before insert or update on public.findings
  for each row execute function proofready_private.validate_reference_lists();

-- Atomic, retry-safe onboarding. Caller identity is never accepted as an argument.
create function public.complete_onboarding(selected_regime text, selected_year text default '2026-27')
returns uuid language plpgsql security invoker set search_path = '' as $$
declare owner_id uuid := auth.uid(); workspace_id uuid;
begin
  if owner_id is null or selected_regime not in ('old', 'new') or selected_regime is null
    or selected_year is distinct from '2026-27' then
    raise exception 'invalid_onboarding_request' using errcode = '22023';
  end if;
  insert into public.profiles(id) values (owner_id) on conflict (id) do nothing;
  if not exists (select 1 from public.profiles where id = owner_id and account_status = 'active') then
    raise exception 'account_unavailable' using errcode = '42501';
  end if;
  insert into public.tax_years(user_id, label, starts_on, ends_on, regime, regime_confirmed_at, ruleset_version)
  values (owner_id, '2026-27', date '2026-04-01', date '2027-03-31', selected_regime, now(), '2026-27.unpublished')
  on conflict (user_id, label) do update set regime = excluded.regime,
    regime_confirmed_at = case when public.tax_years.regime = excluded.regime
      then public.tax_years.regime_confirmed_at else excluded.regime_confirmed_at end
  returning id into workspace_id;
  return workspace_id;
end $$;
revoke all on function public.complete_onboarding(text, text) from public, anon;
grant execute on function public.complete_onboarding(text, text) to authenticated;
revoke all on all functions in schema proofready_private from public, anon;
grant execute on all functions in schema proofready_private to authenticated;

-- Storage metadata is owned by Supabase. Only its supported object policies are added.
insert into storage.buckets(id, name, public, file_size_limit, allowed_mime_types)
values ('documents', 'documents', false, 10485760, array['application/octet-stream'])
on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

create policy documents_owner_folder on storage.objects for all to authenticated
  using (bucket_id = 'documents' and (storage.foldername(name))[1] = (select auth.uid())::text
    and exists (select 1 from public.tax_years where user_id = (select auth.uid())
      and id::text = (storage.foldername(name))[2]))
  with check (bucket_id = 'documents' and (storage.foldername(name))[1] = (select auth.uid())::text
    and exists (select 1 from public.tax_years where user_id = (select auth.uid())
      and id::text = (storage.foldername(name))[2]));
