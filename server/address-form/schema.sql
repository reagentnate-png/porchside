-- Address form (/card on the agent's own site): friends and past clients type in where they'd like their card mailed.
-- The page writes here as the anonymous visitor and can never read anything back. Porchside, signed in, reads the
-- answers, fills in the person's card and marks them imported. Safe to run more than once.
create table if not exists public.address_intake (
  id uuid primary key default gen_random_uuid(),
  owner_id text not null default 'fbca4fb5-cb1c-4a53-85ff-a62bfdd7e865',
  first text not null check (char_length(btrim(first)) between 1 and 60),
  last text not null check (char_length(btrim(last)) between 1 and 80),
  street text not null check (char_length(btrim(street)) between 3 and 120),
  unit text check (char_length(unit) <= 30),
  city text not null check (char_length(btrim(city)) between 2 and 60),
  state text not null check (state ~ '^[A-Z]{2}$'),
  zip text not null check (zip ~ '^\d{5}$'),
  phone text check (char_length(phone) <= 40),
  email text check (char_length(email) <= 200 and email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  source text check (char_length(source) <= 40),
  consent boolean not null default false,
  consent_text text check (char_length(consent_text) <= 600),
  created_at timestamptz not null default now(),
  imported_at timestamptz,
  check (consent = false or (phone is not null and char_length(regexp_replace(phone, '\D', '', 'g')) >= 10 and consent_text is not null and consent_text = 'I agree that Nathaniel Richards of LPT Realty and his assistant may call and text me at the number above about buying, selling or owning a home, including with automated technology and AI-generated voice. Consent isn''t required to get a card, or to buy or sell. Message and data rates may apply. Reply STOP to opt out.'))
);

create or replace function public.address_intake_stamp() returns trigger language plpgsql as $$
begin new.created_at := now(); new.owner_id := 'fbca4fb5-cb1c-4a53-85ff-a62bfdd7e865'; new.imported_at := null;
  new.source := nullif(left(regexp_replace(coalesce(new.source, ''), '[^A-Za-z0-9-]', '', 'g'), 40), ''); return new; end $$;
drop trigger if exists address_intake_stamp on public.address_intake;
create trigger address_intake_stamp before insert on public.address_intake for each row execute function public.address_intake_stamp();

alter table public.address_intake enable row level security;
revoke all on public.address_intake from public, anonymous, authenticated;
grant insert (first, last, street, unit, city, state, zip, phone, email, source, consent, consent_text) on public.address_intake to anonymous;
grant select on public.address_intake to authenticated;
grant update (imported_at) on public.address_intake to authenticated;
drop policy if exists address_intake_public_insert on public.address_intake;
create policy address_intake_public_insert on public.address_intake for insert to anonymous with check (true);
drop policy if exists address_intake_read_own on public.address_intake;
create policy address_intake_read_own on public.address_intake for select to authenticated using ((select auth.user_id()) = owner_id);
drop policy if exists address_intake_mark_own on public.address_intake;
create policy address_intake_mark_own on public.address_intake for update to authenticated using ((select auth.user_id()) = owner_id) with check ((select auth.user_id()) = owner_id);

-- When the match is only by name, Porchside leaves the answer as a suggestion to approve. The signed-in owner may
-- add suggestions for their own account only, always open, and only ones that came from this form.
grant insert (owner_id, contact_id, field, value, source) on public.contact_suggestions to authenticated;
drop policy if exists contact_suggestions_form_add on public.contact_suggestions;
create policy contact_suggestions_form_add on public.contact_suggestions for insert to authenticated
  with check ((select auth.user_id()) = owner_id and status = 'open' and source like 'your address form%');
