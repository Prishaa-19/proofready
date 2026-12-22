-- Auth guests also use the authenticated role. Deny them even if guest sign-in
-- is enabled later. All workspace/storage policies depend on a visible profile.
create policy profiles_non_anonymous on public.profiles as restrictive for all to authenticated
  using (coalesce(((select auth.jwt())->>'is_anonymous')::boolean, false) = false)
  with check (coalesce(((select auth.jwt())->>'is_anonymous')::boolean, false) = false);

-- SQL CHECK accepts NULL. A malformed JSON envelope must return false, not let
-- JSON null members turn a failed validator into an unknown/accepted result.
alter table public.extracted_fields drop constraint typed_field_values;
alter table public.extracted_fields add constraint typed_field_values check (
  value_type = 'amount_paise' or (
    coalesce(proofready_private.valid_field_value(value_type, suggested_value), false)
    and coalesce(proofready_private.valid_field_value(value_type, confirmed_value), false)));
