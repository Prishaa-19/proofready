-- A changed landlord/PAN must not inherit a prior declaration confirmation.
create function proofready_private.landlord_confirmation_changed() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if (new.name,new.address,new.relationship,new.pan_ciphertext,new.pan_last4) is distinct from
    (old.name,old.address,old.relationship,old.pan_ciphertext,old.pan_last4) then
    update public.declarations set status = 'draft',confirmed_at = null
      where landlord_id = new.id and user_id = new.user_id and tax_year_id = new.tax_year_id and status = 'confirmed';
  end if;
  return null;
end $$;
revoke all on function proofready_private.landlord_confirmation_changed() from public,anon,authenticated;
create trigger landlord_confirmation_changed after update on public.landlords
  for each row execute function proofready_private.landlord_confirmation_changed();
