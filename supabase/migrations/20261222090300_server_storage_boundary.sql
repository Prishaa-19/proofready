-- Storage credentials belong to the server, not user sessions. A restrictive
-- fence also prevents a future permissive policy from reopening this bucket.
drop policy if exists documents_owner_folder on storage.objects;
create policy documents_no_direct_user_access on storage.objects as restrictive
  for all to anon, authenticated
  using (bucket_id <> 'documents') with check (bucket_id <> 'documents');

-- Clients must not forge an upload reservation, its expected hash/path/envelope,
-- or verification status. Owner SELECT remains protected by the existing RLS.
revoke insert, update, delete on public.documents from public, anon, authenticated;
grant usage on schema public, proofready_private to service_role;
grant select, insert, update, delete on public.documents to service_role;
grant execute on all functions in schema proofready_private to service_role;

alter table public.documents add column upload_expires_at timestamptz;
alter table public.documents add column uploaded_at timestamptz;
alter table public.documents drop constraint documents_status_check;
alter table public.documents add constraint documents_status_check check (status in (
  'pending_upload', 'uploaded', 'uploading', 'awaiting_consent', 'extracting',
  'needs_review', 'ready', 'failed', 'deleting'));
alter table public.documents add constraint pending_upload_expiry check (
  status <> 'pending_upload' or (upload_expires_at is not null and uploaded_at is null));
alter table public.documents add constraint uploaded_verified_at check (
  status <> 'uploaded' or uploaded_at is not null);
