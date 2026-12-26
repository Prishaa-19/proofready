-- Persist only numeric summaries and cited findings, not source text or identifiers.
alter table public.rule_runs add column report_cards jsonb not null default '[]'::jsonb
  check (jsonb_typeof(report_cards) = 'array' and jsonb_array_length(report_cards) <= 6);

create function public.save_gap_report(p_year uuid, p_revision bigint, p_version text, p_digest text,
  p_refs jsonb, p_cards jsonb, p_findings jsonb) returns uuid
language plpgsql security invoker set search_path = '' as $$
declare workspace public.tax_years; run_id uuid := gen_random_uuid();
begin
  if auth.uid() is null or coalesce((auth.jwt()->>'is_anonymous')::boolean,false) then raise exception 'not_authorised' using errcode = '42501'; end if;
  -- Serialises with workspace invalidation. An edit during calculation either
  -- fails this comparison or makes this run stale after this transaction commits.
  select * into workspace from public.tax_years where id = p_year and user_id = auth.uid() for update;
  if not found then raise exception 'not_authorised' using errcode = '42501'; end if;
  if workspace.content_revision <> p_revision or workspace.label <> '2026-27' or workspace.regime_confirmed_at is null
    or workspace.regime not in ('old','new') then raise exception 'stale_report' using errcode = '23514'; end if;
  if coalesce(jsonb_typeof(p_refs),'') <> 'array' or coalesce(jsonb_typeof(p_cards),'') <> 'array'
    or coalesce(jsonb_typeof(p_findings),'') <> 'array' or jsonb_array_length(p_findings) > 2000
    or not coalesce(p_digest ~ '^[a-f0-9]{64}$',false) then raise exception 'invalid_report' using errcode = '23514'; end if;
  if exists(select 1 from jsonb_array_elements(p_refs) r where not exists(select 1 from public.extracted_fields f
    where f.id = (r->>'field_id')::uuid and f.user_id = auth.uid() and f.tax_year_id = p_year
      and f.revision = (r->>'revision')::int and f.review_status = 'confirmed' and f.confirmed_by = auth.uid()
      and f.invalidated_at is null and f.superseded_at is null)) then raise exception 'stale_report' using errcode = '23514'; end if;
  insert into public.rule_runs(id,user_id,tax_year_id,ruleset_version,ruleset_digest,engine_version,input_revision,regime,
    confirmed_field_refs,status,idempotency_key,started_at,finished_at,report_cards)
    values(run_id,auth.uid(),p_year,p_version,p_digest,'report-adapter-v1',p_revision,workspace.regime,
      p_refs,'completed',run_id::text,now(),now(),p_cards);
  insert into public.findings(user_id,tax_year_id,rule_run_id,rule_id,subject_key,outcome,severity,message,fix,source_url,
    source_reference,observed_amount_paise,limit_amount_paise,difference_amount_paise)
    select auth.uid(),p_year,run_id,f.rule_id,f.subject_key,f.outcome,f.severity,f.message,f.fix,f.source_url,
      f.source_reference,f.observed_amount_paise,f.limit_amount_paise,f.difference_amount_paise
    from jsonb_to_recordset(p_findings) as f(rule_id text,subject_key text,outcome text,severity text,message text,fix text,
      source_url text,source_reference text,observed_amount_paise bigint,limit_amount_paise bigint,difference_amount_paise bigint);
  insert into public.audit_log(user_id,tax_year_id,actor_type,actor_user_id,event_type,entity_type,entity_id)
    values(auth.uid(),p_year,'user',auth.uid(),'rules_executed','rule_run',run_id);
  return run_id;
end $$;
revoke all on function public.save_gap_report(uuid,bigint,text,text,jsonb,jsonb,jsonb) from public,anon;
grant execute on function public.save_gap_report(uuid,bigint,text,text,jsonb,jsonb,jsonb) to authenticated;

-- Append manual confirmations atomically; retain correction history and fence
-- concurrent declaration edits instead of deleting a previously confirmed fact.
create function public.confirm_report_fact(p_declaration uuid,p_revision integer,p_key text,p_type text,p_value jsonb,p_amount bigint) returns uuid
language plpgsql security invoker set search_path = '' as $$
declare claim public.declarations; previous public.extracted_fields; result uuid := gen_random_uuid(); expected_type text; allowed_keys text[];
begin
  if auth.uid() is null or coalesce((auth.jwt()->>'is_anonymous')::boolean,false) then raise exception 'not_authorised' using errcode = '42501'; end if;
  select * into claim from public.declarations where id = p_declaration and user_id = auth.uid() for update;
  if not found then raise exception 'not_authorised' using errcode = '42501'; end if;
  if claim.status <> 'confirmed' or claim.revision is distinct from p_revision or not exists(select 1 from public.tax_years y
    where y.id = claim.tax_year_id and y.user_id = auth.uid() and y.label = '2026-27' and y.regime_confirmed_at is not null
      and (y.regime = 'old' or (y.regime = 'new' and claim.category = 'employer_nps'))) then raise exception 'stale_fact' using errcode = '23514'; end if;
  allowed_keys := case claim.category when 'hra' then array['salary','hra_received','occupied','owned']
    when 'section_123' then array['eligible'] when 'section_126' then array['beneficiary_eligible','scheme_eligible','attributed','uninsured']
    when 'home_loan_interest' then array['purpose','borrowed_on','completed_on','pre_completion']
    when 'employer_nps' then array['employer','notified'] else array[]::text[] end;
  expected_type := case when p_key in ('salary','hra_received','pre_completion') then 'amount_paise'
    when p_key in ('borrowed_on','completed_on') then 'date' when p_key in ('purpose','employer') then 'text' else 'boolean' end;
  if p_key is null or not p_key = any(allowed_keys) or p_type is distinct from expected_type then raise exception 'invalid_fact' using errcode = '23514'; end if;
  select * into previous from public.extracted_fields where declaration_id = claim.id and user_id = auth.uid()
    and document_id is null and field_key = 'report.' || p_key order by created_at desc,revision desc limit 1;
  update public.extracted_fields set superseded_at = now() where declaration_id = claim.id and user_id = auth.uid()
    and document_id is null and field_key = 'report.' || p_key and superseded_at is null;
  insert into public.extracted_fields(id,user_id,tax_year_id,logical_field_id,revision,supersedes_id,declaration_id,
    field_key,source_kind,source_revision,value_type,review_status,confirmed_at,confirmed_by,confirmed_value,confirmed_amount_paise)
    values(result,auth.uid(),claim.tax_year_id,coalesce(previous.logical_field_id,result),coalesce(previous.revision,0)+1,previous.id,claim.id,
      'report.' || p_key,'manual',claim.revision,p_type,'confirmed',now(),auth.uid(),p_value,p_amount);
  return result;
end $$;
revoke all on function public.confirm_report_fact(uuid,integer,text,text,jsonb,bigint) from public,anon;
grant execute on function public.confirm_report_fact(uuid,integer,text,text,jsonb,bigint) to authenticated;
