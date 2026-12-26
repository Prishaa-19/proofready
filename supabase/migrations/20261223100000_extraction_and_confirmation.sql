alter table public.documents add column text_envelope jsonb;
alter table public.documents add column extraction_run_id uuid;
alter table public.documents add column extraction_completed_at timestamptz;
alter table public.documents add constraint encrypted_document_text check (text_envelope is null or
  (proofready_private.keys_allowed(text_envelope, array['version','algorithm','ciphertext','nonce','tag','key_version'])
    and text_envelope ?& array['version','algorithm','ciphertext','nonce','tag','key_version']
    and text_envelope->>'algorithm' = 'AES-256-GCM'));
alter table public.extracted_fields drop constraint extracted_fields_source_kind_check;
alter table public.extracted_fields add constraint extracted_fields_source_kind_check check (source_kind in ('manual','pdf_text','local_ocr','ocr_ai'));
alter table public.extracted_fields add constraint safe_extracted_amounts check (
  (suggested_amount_paise is null or suggested_amount_paise between 0 and 9007199254740991)
  and (confirmed_amount_paise is null or confirmed_amount_paise between 0 and 9007199254740991));

-- Source revision must not change merely because processing/status metadata does.
create function proofready_private.document_source_revision() returns trigger language plpgsql set search_path = '' as $$
begin
  if (new.content_digest,new.storage_path,new.kind,new.file_envelope,new.income_period_start,new.income_period_end)
    is not distinct from (old.content_digest,old.storage_path,old.kind,old.file_envelope,old.income_period_start,old.income_period_end)
  then new.revision := old.revision; end if;
  return new;
end $$;
revoke all on function proofready_private.document_source_revision() from public,anon,authenticated;
create trigger zz_document_source_revision before update on public.documents for each row execute function proofready_private.document_source_revision();
drop trigger document_workspace_changed on public.documents;
create function proofready_private.document_workspace_changed() returns trigger language plpgsql security definer set search_path = '' as $$
declare owner_id uuid; workspace uuid; source uuid; invalidate boolean := false;
begin
  if tg_op = 'DELETE' then owner_id := old.user_id; workspace := old.tax_year_id; source := old.id; invalidate := true;
  else
    owner_id := new.user_id; workspace := new.tax_year_id; source := new.id;
    if tg_op = 'UPDATE' then invalidate := new.revision <> old.revision or new.extraction_run_id is distinct from old.extraction_run_id or new.status in ('deleting','failed'); end if;
  end if;
  update public.tax_years set content_revision = content_revision + 1 where id = workspace and user_id = owner_id;
  update public.rule_runs set status = 'stale' where tax_year_id = workspace and user_id = owner_id and status in ('queued','running','completed');
  if invalidate then update public.extracted_fields set invalidated_at = now() where document_id = source and user_id = owner_id and tax_year_id = workspace; end if;
  return null;
end $$;
revoke all on function proofready_private.document_workspace_changed() from public,anon,authenticated;
create trigger document_workspace_changed after insert or update or delete on public.documents for each row execute function proofready_private.document_workspace_changed();

create function public.begin_document_extraction(p_document_id uuid,p_revision integer,p_digest text,p_ai boolean) returns uuid
language plpgsql security definer set search_path = '' as $$
declare doc public.documents; run uuid := gen_random_uuid();
begin
  if auth.uid() is null or coalesce((auth.jwt()->>'is_anonymous')::boolean,false) then raise exception 'not_authorised' using errcode = '42501'; end if;
  select * into doc from public.documents where id = p_document_id and user_id = auth.uid() for update;
  if not found or not exists(select 1 from public.profiles where id = auth.uid() and account_status = 'active') then raise exception 'not_authorised' using errcode = '42501'; end if;
  if doc.uploaded_at is null or doc.origin <> 'uploaded' or doc.revision is distinct from p_revision or
    not (doc.status in ('uploaded','needs_review','ready') or (doc.status = 'extracting' and doc.updated_at < now() - interval '2 minutes'))
    or not coalesce(p_digest ~ '^[a-f0-9]{64}$',false) or p_ai is null then raise exception 'stale_or_unavailable' using errcode = '23514'; end if;
  update public.documents set status = 'extracting',extraction_run_id = run,error_code = null,
    ai_consent = case when p_ai then jsonb_build_object('notice_version','text-data-v1','document_revision',p_revision,'text_digest',p_digest,'granted_at',now()) else null end
    where id = doc.id;
  return run;
end $$;

create function public.finish_document_extraction(p_document_id uuid,p_revision integer,p_run uuid,p_fields jsonb,p_text jsonb,p_method text,p_model text,p_pages integer) returns boolean
language plpgsql security definer set search_path = '' as $$
declare doc public.documents; item jsonb; allowed text[]; field_id uuid; count_fields integer; expected_type text;
begin
  if auth.uid() is null or coalesce((auth.jwt()->>'is_anonymous')::boolean,false) then raise exception 'not_authorised' using errcode = '42501'; end if;
  select * into doc from public.documents where id = p_document_id and user_id = auth.uid() for update;
  if not found or not exists(select 1 from public.profiles where id = auth.uid() and account_status = 'active') then raise exception 'not_authorised' using errcode = '42501'; end if;
  if doc.status <> 'extracting' or doc.extraction_run_id is distinct from p_run or p_run is null or doc.revision is distinct from p_revision or not coalesce(p_method in ('pdf_text','local_ocr'),false)
    or not coalesce(p_pages between 1 and 30,false) or p_text is null or (p_model is not null and doc.ai_consent is null) or coalesce(jsonb_typeof(p_fields),'') <> 'array' then raise exception 'stale_or_invalid_extraction' using errcode = '23514'; end if;
  allowed := case doc.kind
    when 'rent_receipt' then array['landlord_name','landlord_pan','amount','period_start','period_end','payment_date']
    when 'insurance_premium' then array['insurer','policy_holder','insured_persons','premium','payment_mode','payment_date']
    when 'section_123_proof' then array['proof_type','amount','payment_date','name']
    when 'home_loan_certificate' then array['lender','interest','principal','period_start','period_end']
    when 'lta_proof' then array['traveller','from','to','journey_date','fare'] else array[]::text[] end;
  select count(distinct value->>'key') into count_fields from jsonb_array_elements(p_fields);
  if jsonb_array_length(p_fields) <> cardinality(allowed) or count_fields <> cardinality(allowed) then raise exception 'invalid_field_set' using errcode = '23514'; end if;
  update public.extracted_fields set superseded_at = now() where document_id = doc.id and user_id = doc.user_id and superseded_at is null;
  update public.documents set text_envelope = p_text,page_count = p_pages,extraction_method = p_method,extraction_model = p_model,
    extraction_schema_version = 'proof-fields-v1',prompt_version = case when p_model is not null then 'text-data-v1' end,
    extraction_completed_at = now(),status = case when cardinality(allowed) = 0 then 'ready' else 'needs_review' end where id = doc.id;
  for item in select value from jsonb_array_elements(p_fields) loop
    expected_type := case when item->>'key' in ('amount','premium','interest','principal','fare') then 'amount_paise'
      when item->>'key' in ('period_start','period_end','payment_date','journey_date') then 'date'
      when item->>'key' = 'landlord_pan' then 'pan' else 'text' end;
    if not proofready_private.keys_allowed(item,array['id','key','type','value','amount','confidence','page']) or not (item->>'key' = any(allowed))
      or item->>'type' is distinct from expected_type or (item->>'page')::integer not between 1 and p_pages then raise exception 'invalid_field' using errcode = '23514'; end if;
    field_id := (item->>'id')::uuid;
    insert into public.extracted_fields(id,user_id,tax_year_id,logical_field_id,document_id,field_key,source_kind,source_revision,source_location,
      value_type,suggested_value,suggested_amount_paise,confidence)
    values(field_id,doc.user_id,doc.tax_year_id,field_id,doc.id,item->>'key',case when p_model is not null then 'ocr_ai' else p_method end,p_revision,
      case when item->>'page' is not null then jsonb_build_object('page',(item->>'page')::integer) end,
      item->>'type',nullif(item->'value','null'::jsonb),(item->>'amount')::bigint,item->>'confidence');
  end loop;
  return true;
end $$;

create function public.confirm_document_field(p_field_id uuid,p_revision integer,p_value jsonb,p_amount bigint,p_keep boolean) returns uuid
language plpgsql security definer set search_path = '' as $$
declare current_field public.extracted_fields; doc public.documents; new_id uuid := gen_random_uuid(); confirmed jsonb; amount bigint;
begin
  if auth.uid() is null or coalesce((auth.jwt()->>'is_anonymous')::boolean,false) then raise exception 'not_authorised' using errcode = '42501'; end if;
  select * into current_field from public.extracted_fields where id = p_field_id and user_id = auth.uid();
  if not found or not exists(select 1 from public.profiles where id = auth.uid() and account_status = 'active') then raise exception 'not_authorised' using errcode = '42501'; end if;
  select * into doc from public.documents where id = current_field.document_id and user_id = auth.uid() for update;
  select * into current_field from public.extracted_fields where id = p_field_id and user_id = auth.uid() for update;
  if doc.id is null or doc.status not in ('needs_review','ready') or current_field.revision is distinct from p_revision or current_field.superseded_at is not null
    or current_field.invalidated_at is not null or current_field.source_revision <> doc.revision then raise exception 'stale_field' using errcode = '23514'; end if;
  confirmed := case when p_keep then case when current_field.review_status = 'confirmed' then current_field.confirmed_value else current_field.suggested_value end else nullif(p_value,'null'::jsonb) end;
  amount := case when p_keep then case when current_field.review_status = 'confirmed' then current_field.confirmed_amount_paise else current_field.suggested_amount_paise end else p_amount end;
  if (current_field.value_type = 'amount_paise' and (amount is null or amount not between 0 and 9007199254740991 or confirmed is not null))
    or (current_field.value_type <> 'amount_paise' and (confirmed is null or amount is not null)) then raise exception 'missing_or_invalid_value' using errcode = '23514'; end if;
  update public.extracted_fields set superseded_at = now() where id = current_field.id;
  insert into public.extracted_fields(id,user_id,tax_year_id,logical_field_id,revision,supersedes_id,document_id,field_key,source_kind,source_revision,source_location,
    value_type,suggested_value,suggested_amount_paise,confirmed_value,confirmed_amount_paise,confidence,review_status,confirmed_at,confirmed_by)
  values(new_id,current_field.user_id,current_field.tax_year_id,current_field.logical_field_id,current_field.revision+1,current_field.id,doc.id,current_field.field_key,
    current_field.source_kind,current_field.source_revision,current_field.source_location,current_field.value_type,current_field.suggested_value,current_field.suggested_amount_paise,
    confirmed,amount,current_field.confidence,'confirmed',now(),auth.uid());
  update public.documents set status = case when exists(select 1 from public.extracted_fields where document_id = doc.id and superseded_at is null and invalidated_at is null and review_status <> 'confirmed') then 'needs_review' else 'ready' end where id = doc.id;
  return new_id;
end $$;
revoke all on function public.begin_document_extraction(uuid,integer,text,boolean),public.finish_document_extraction(uuid,integer,uuid,jsonb,jsonb,text,text,integer),public.confirm_document_field(uuid,integer,jsonb,bigint,boolean) from public,anon;
grant execute on function public.begin_document_extraction(uuid,integer,text,boolean),public.finish_document_extraction(uuid,integer,uuid,jsonb,jsonb,text,text,integer),public.confirm_document_field(uuid,integer,jsonb,bigint,boolean) to authenticated;
