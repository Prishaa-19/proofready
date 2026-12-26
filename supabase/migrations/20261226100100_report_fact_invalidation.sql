-- Confirming/correcting a field must invalidate cached reports even when the
-- parent document's status does not change (including manual report facts).
create trigger extracted_fields_workspace_changed after insert or update or delete on public.extracted_fields
  for each row execute function proofready_private.invalidate_workspace();
