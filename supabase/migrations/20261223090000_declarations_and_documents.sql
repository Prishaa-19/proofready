-- Monetary components remain typed whole-paise columns, not general JSON.
alter table public.declarations add column monthly_rent_paise bigint check (monthly_rent_paise between 0 and 9007199254740991);
alter table public.declarations add column salary_paise bigint check (salary_paise between 0 and 9007199254740991);
alter table public.declarations add constraint declaration_component_categories check (
  (monthly_rent_paise is null or category = 'hra') and (salary_paise is null or category = 'employer_nps'));
alter table public.declarations drop constraint declaration_detail_keys;
alter table public.declarations add constraint declaration_detail_keys check (
  proofready_private.keys_allowed(details, array['city', 'employer_type', 'payment_mode', 'relationship',
    'coverage_start', 'coverage_end', 'completion_date', 'borrowing_date', 'property_use',
    'investment_category', 'beneficiary', 'senior_citizen', 'uninsured', 'journey_start', 'journey_end',
    'transport_mode', 'destination', 'traveller_relationship', 'dependency_status', 'children_count',
    'previous_journeys', 'carryover', 'health_kind', 'lender_certificate', 'domestic']));

alter table public.documents drop constraint documents_kind_check;
alter table public.documents add constraint documents_kind_check check (kind in (
  'supporting_proof', 'form_130', 'ais', 'form_168', 'form_16', 'form_26as', 'rent_receipt',
  'rent_agreement', 'insurance_premium', 'section_123_proof', 'home_loan_certificate', 'lta_proof',
  'form_124_summary', 'proof_zip', 'data_export'));
-- rent_receipt is now both an uploaded proof and a possible generated document.
alter table public.documents drop constraint documents_check2;
alter table public.documents add constraint uploaded_document_limits check (
  origin <> 'uploaded' or (mime_type in ('application/pdf', 'image/jpeg', 'image/png')
    and size_bytes between 1 and 10485760 and (page_count is null or page_count <= 30)
    and kind not in ('form_124_summary', 'proof_zip', 'data_export')));

-- Pending URLs may still be valid: deleted reservations become tombstones until
-- expiry. An active duplicate is denied atomically within this owner/year only.
create unique index documents_active_digest on public.documents(user_id, tax_year_id, content_digest)
  where origin = 'uploaded' and status not in ('failed', 'deleting');

create function proofready_private.invalidate_workspace() returns trigger
language plpgsql security definer set search_path = '' as $$
declare row_owner uuid; workspace uuid; source_id uuid;
begin
  if tg_op = 'DELETE' then row_owner := old.user_id; workspace := old.tax_year_id; source_id := old.id;
  else row_owner := new.user_id; workspace := new.tax_year_id; source_id := new.id; end if;
  update public.tax_years set content_revision = content_revision + 1 where id = workspace and user_id = row_owner;
  update public.rule_runs set status = 'stale' where tax_year_id = workspace and user_id = row_owner and status in ('queued','running','completed');
  if tg_table_name = 'declarations' and tg_op <> 'INSERT' then
    update public.extracted_fields set invalidated_at = now() where declaration_id = source_id and user_id = row_owner and tax_year_id = workspace;
  elsif tg_table_name = 'landlords' and tg_op <> 'INSERT' then
    update public.extracted_fields set invalidated_at = now() where landlord_id = source_id and user_id = row_owner and tax_year_id = workspace;
  elsif tg_table_name = 'documents' and tg_op <> 'INSERT' then
    update public.extracted_fields set invalidated_at = now() where document_id = source_id and user_id = row_owner and tax_year_id = workspace;
  end if;
  return null;
end $$;
revoke all on function proofready_private.invalidate_workspace() from public, anon, authenticated;
create trigger declaration_workspace_changed after insert or update or delete on public.declarations for each row execute function proofready_private.invalidate_workspace();
create trigger landlord_workspace_changed after insert or update or delete on public.landlords for each row execute function proofready_private.invalidate_workspace();
create trigger document_workspace_changed after insert or update or delete on public.documents for each row execute function proofready_private.invalidate_workspace();
