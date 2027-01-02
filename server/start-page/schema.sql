-- Start page (start.reagentnathaniel.com): the general consultation (/talk) and agent (/agents) forms.
-- The page writes here as the anonymous visitor and can never read anything back. Porchside, signed in, reads the
-- answers, files them and marks them imported. Nothing here goes to Lofty by itself. Safe to run more than once.
create table if not exists public.start_intake (
  id uuid primary key default gen_random_uuid(),
  owner_id text not null default 'fbca4fb5-cb1c-4a53-85ff-a62bfdd7e865',
  kind text not null check (kind in ('consult', 'agent')),
  first text not null check (char_length(btrim(first)) between 1 and 60),
  last text check (char_length(last) <= 80),
  phone text not null check (char_length(phone) <= 40 and char_length(regexp_replace(phone, '\D', '', 'g')) between 10 and 15),
  email text not null check (char_length(email) between 5 and 200 and email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  topics text[] not null check (cardinality(topics) between 1 and 6),
  timeline text check (timeline in ('0-3', '3-6', '6-12', '12+')),
  license text check (license in ('yes', 'working', 'no')),
  area text check (char_length(area) <= 120),
  message text check (char_length(message) <= 1000),
  source text check (char_length(source) <= 40),
  campaign text check (char_length(campaign) <= 50),
  consent boolean not null default false,
  consent_text text check (char_length(consent_text) <= 600),
  created_at timestamptz not null default now(),
  imported_at timestamptz,
  check ((kind = 'consult' and topics <@ array['buying', 'selling', 'investing', 'renting', 'question', 'unsure'])
    or (kind = 'agent' and topics <@ array['lpt', 'community', 'team'] and license is not null)),
  check (consent = false or (consent_text is not null and consent_text = case kind
    when 'agent' then 'Yes, Nathaniel Richards of LPT Realty may text and email me about working together. Message and data rates may apply. Reply STOP to opt out. Consent isn''t required to send this.'
    else 'Yes, Nathaniel Richards of LPT Realty may text and email me about my real estate plans. Message and data rates may apply. Reply STOP to opt out. Consent isn''t required to get my next step.' end))
);

create or replace function public.start_intake_stamp() returns trigger language plpgsql as $$
begin new.created_at := now(); new.owner_id := 'fbca4fb5-cb1c-4a53-85ff-a62bfdd7e865'; new.imported_at := null;
  new.source := nullif(left(regexp_replace(coalesce(new.source, ''), '[^A-Za-z0-9_-]', '', 'g'), 40), '');
  new.campaign := nullif(left(regexp_replace(coalesce(new.campaign, ''), '[^A-Za-z0-9_-]', '', 'g'), 50), ''); return new; end $$;
drop trigger if exists start_intake_stamp on public.start_intake;
create trigger start_intake_stamp before insert on public.start_intake for each row execute function public.start_intake_stamp();

alter table public.start_intake enable row level security;
revoke all on public.start_intake from public, anonymous, authenticated;
grant insert (kind, first, last, phone, email, topics, timeline, license, area, message, source, campaign, consent, consent_text) on public.start_intake to anonymous;
grant select on public.start_intake to authenticated;
grant update (imported_at) on public.start_intake to authenticated;
drop policy if exists start_intake_public_insert on public.start_intake;
create policy start_intake_public_insert on public.start_intake for insert to anonymous with check (true);
drop policy if exists start_intake_read_own on public.start_intake;
create policy start_intake_read_own on public.start_intake for select to authenticated using ((select auth.user_id()) = owner_id);
drop policy if exists start_intake_mark_own on public.start_intake;
create policy start_intake_mark_own on public.start_intake for update to authenticated using ((select auth.user_id()) = owner_id) with check ((select auth.user_id()) = owner_id);
