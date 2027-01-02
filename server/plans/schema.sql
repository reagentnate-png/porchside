-- Flyer plan signups: a buyer who scans a flyer QR code can get that flyer's plan with just a name and email,
-- without booking a consult. The booking page writes here as the anonymous visitor; Porchside reads, imports
-- each signup as a contact who raised a hand as a buyer, and marks it imported.
create table if not exists public.plan_signups (
  id uuid primary key default gen_random_uuid(),
  owner_id text not null default 'fbca4fb5-cb1c-4a53-85ff-a62bfdd7e865',
  name text not null check (char_length(name) between 1 and 120),
  email text not null check (char_length(email) between 5 and 200 and email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  phone text check (char_length(phone) <= 40),
  source text check (char_length(source) <= 40),
  consent boolean not null default false,
  consent_text text check (char_length(consent_text) <= 600),
  created_at timestamptz not null default now(),
  imported_at timestamptz,
  check (consent = false or (phone is not null and char_length(regexp_replace(phone, '\D', '', 'g')) >= 7 and consent_text = 'I agree that Nathaniel Richards of LPT Realty may call and text me at the number above about buying a home, including with automated technology. Consent isn''t required to get this download or to buy. Message and data rates may apply. Reply STOP to opt out.'))
);

create or replace function public.plan_signups_stamp() returns trigger language plpgsql as $$
begin new.created_at := now(); new.owner_id := 'fbca4fb5-cb1c-4a53-85ff-a62bfdd7e865'; new.imported_at := null;
  new.source := nullif(left(regexp_replace(coalesce(new.source, ''), '[^A-Za-z0-9-]', '', 'g'), 40), ''); return new; end $$;
drop trigger if exists plan_signups_stamp on public.plan_signups;
create trigger plan_signups_stamp before insert on public.plan_signups for each row execute function public.plan_signups_stamp();

alter table public.plan_signups enable row level security;
revoke all on public.plan_signups from public, anonymous, authenticated;
grant insert (name, email, phone, source, consent, consent_text) on public.plan_signups to anonymous;
grant select (id, owner_id, name, email, phone, source, consent, consent_text, created_at, imported_at) on public.plan_signups to authenticated;
grant update (imported_at) on public.plan_signups to authenticated;
drop policy if exists plan_signups_public_insert on public.plan_signups;
create policy plan_signups_public_insert on public.plan_signups for insert to anonymous with check (true);
drop policy if exists plan_signups_read_own on public.plan_signups;
create policy plan_signups_read_own on public.plan_signups for select to authenticated using ((select auth.user_id()) = owner_id);
drop policy if exists plan_signups_mark_own on public.plan_signups;
create policy plan_signups_mark_own on public.plan_signups for update to authenticated using ((select auth.user_id()) = owner_id) with check ((select auth.user_id()) = owner_id);
