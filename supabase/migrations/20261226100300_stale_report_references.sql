-- Validate references when written, not when merely marking an old run stale.
-- In particular, deleting a confirmed field must be able to invalidate a run
-- whose historical JSON reference now points to that removed source.
-- Owner/year remain immutable under touch_row; changed lists are still checked.
drop trigger run_reference_lists on public.rule_runs;
create trigger run_reference_lists before insert or update of confirmed_field_refs on public.rule_runs
  for each row execute function proofready_private.validate_reference_lists();
