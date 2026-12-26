-- Deletion revokes derived plaintext field reads as well as the file URL.
create policy document_fields_live_source on public.extracted_fields as restrictive for all to authenticated
  using (document_id is null or exists(select 1 from public.documents d where d.id = document_id and d.user_id = extracted_fields.user_id
    and d.tax_year_id = extracted_fields.tax_year_id and d.status not in ('deleting','failed','pending_upload')))
  with check (document_id is null or exists(select 1 from public.documents d where d.id = document_id and d.user_id = extracted_fields.user_id
    and d.tax_year_id = extracted_fields.tax_year_id and d.status not in ('deleting','failed','pending_upload')));

create function public.revoke_document_ai(p_document_id uuid) returns boolean
language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null or coalesce((auth.jwt()->>'is_anonymous')::boolean,false) then raise exception 'not_authorised' using errcode = '42501'; end if;
  update public.documents set ai_consent = null,
    extraction_run_id = case when status = 'extracting' then null else extraction_run_id end,
    status = case when status = 'extracting' then 'uploaded' else status end
    where id = p_document_id and user_id = auth.uid() and exists(select 1 from public.profiles where id = auth.uid() and account_status = 'active');
  if not found then raise exception 'not_authorised' using errcode = '42501'; end if;
  return true;
end $$;
revoke all on function public.revoke_document_ai(uuid) from public,anon;
grant execute on function public.revoke_document_ai(uuid) to authenticated;

-- No source text, values, PAN, passwords or model request/response bodies here.
create function proofready_private.record_extraction_audit() returns trigger language plpgsql security definer set search_path = '' as $$
declare actor text := case when auth.uid() = new.user_id then 'user' else 'system' end;
  actor_id uuid := case when auth.uid() = new.user_id then auth.uid() else null end;
begin
  if tg_table_name = 'documents' then
    if old.ai_consent is distinct from new.ai_consent then
      if old.ai_consent is not null then insert into public.audit_log(user_id,tax_year_id,actor_type,actor_user_id,event_type,entity_type,entity_id,metadata)
        values(new.user_id,new.tax_year_id,actor,actor_id,'consent_revoked','document',new.id,jsonb_build_object('revision',new.revision,'notice_version','text-data-v1')); end if;
      if new.ai_consent is not null then insert into public.audit_log(user_id,tax_year_id,actor_type,actor_user_id,event_type,entity_type,entity_id,metadata)
        values(new.user_id,new.tax_year_id,actor,actor_id,'consent_granted','document',new.id,jsonb_build_object('revision',new.revision,'notice_version','text-data-v1')); end if;
    end if;
  elsif new.review_status = 'confirmed' then
    insert into public.audit_log(user_id,tax_year_id,actor_type,actor_user_id,event_type,entity_type,entity_id,metadata)
      values(new.user_id,new.tax_year_id,actor,actor_id,'field_confirmed','extracted_field',new.id,jsonb_build_object('revision',new.revision));
  end if;
  return null;
end $$;
revoke all on function proofready_private.record_extraction_audit() from public,anon,authenticated;
create trigger document_consent_audit after update on public.documents for each row execute function proofready_private.record_extraction_audit();
create trigger field_confirmation_audit after insert on public.extracted_fields for each row execute function proofready_private.record_extraction_audit();
