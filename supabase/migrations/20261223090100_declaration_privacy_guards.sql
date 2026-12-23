-- Defence in depth for owner-JWT callers bypassing the normal server form.
-- These checks reject common identifiers, not all possible encodings of PII.
create function proofready_private.safe_declaration_text(value text) returns boolean
language sql immutable set search_path = '' as $$
  select value is null or (
    translate(value, '०१२३४५६७८९０１２３４５６７８９', '01234567890123456789')
      !~ '([0-9][[:space:]-]*){12}'
    and value !~* '[A-Z]{5}[0-9]{4}[A-Z]'
    and value !~* 'aadha+a?r|आधार');
$$;
revoke all on function proofready_private.safe_declaration_text(text) from public, anon;
grant execute on function proofready_private.safe_declaration_text(text) to authenticated, service_role;

alter table public.landlords add constraint landlord_plaintext_identifiers check (
  proofready_private.safe_declaration_text(name) and proofready_private.safe_declaration_text(address::text)
  and proofready_private.safe_declaration_text(relationship));
alter table public.declarations add constraint declaration_plaintext_identifiers check (
  proofready_private.safe_declaration_text(label) and proofready_private.safe_declaration_text(details::text));
alter table public.declarations add constraint safe_declared_amount check (
  declared_amount_paise between 0 and 9007199254740991);
