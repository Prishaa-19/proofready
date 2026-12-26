-- Typed ordinary text must not become a plaintext PAN/Aadhaar storage bypass.
alter table public.extracted_fields add constraint extracted_text_identifiers check (
  value_type <> 'text' or (
    proofready_private.safe_declaration_text(suggested_value #>> '{}')
    and proofready_private.safe_declaration_text(confirmed_value #>> '{}')));
