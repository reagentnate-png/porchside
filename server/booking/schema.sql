-- Buyer consult booking page: tables and the only functions the public page can call.
-- The public (anonymous) can never read a table here: it can ask for open times, book one,
-- and view or cancel a booking it holds the private link for.

create table if not exists public.booking_pages (
  id text primary key check (id ~ '^[a-z0-9-]{3,40}$'),
  owner_id text not null default auth.user_id(),
  published boolean not null default false,
  settings jsonb not null default '{}'::jsonb,
  busy_through timestamptz,      -- how far ahead the calendar has been read; no time after this is offered
  busy_synced_at timestamptz,
  updated_at timestamptz not null default now()
);

-- Busy times copied from the owner's calendar (times only, never titles) plus times blocked by hand.
create table if not exists public.booking_busy (
  id uuid primary key default gen_random_uuid(),
  owner_id text not null default auth.user_id(),
  starts timestamptz not null,
  ends timestamptz not null,
  source text not null default 'manual' check (source in ('google', 'manual')),
  check (ends > starts)
);
create index if not exists booking_busy_owner on public.booking_busy (owner_id, starts);

create table if not exists public.consult_bookings (
  id uuid primary key default gen_random_uuid(),
  token uuid not null unique default gen_random_uuid(),
  page_id text not null references public.booking_pages (id),
  owner_id text not null,
  starts timestamptz not null,
  ends timestamptz not null,
  status text not null default 'booked' check (status in ('booked', 'cancelled')),
  cancelled_by text,
  name text not null check (length(name) between 2 and 120),
  email text not null check (length(email) <= 200),
  phone text not null check (length(phone) <= 40),
  kind text not null default 'buyer' check (kind in ('buyer', 'general')),  -- general: a consultation on anything, asked for from the start page
  area text check (length(area) <= 300),
  motivation text not null check (length(motivation) <= 1000),
  timeline text check (timeline in ('0-3', '3-6', '6-12', '12+')),
  financing text check (financing in ('approved', 'talking', 'not-started', 'cash', 'unsure')),
  has_agent text not null check (has_agent in ('no', 'yes', 'unsure')),
  format text not null check (format in ('phone', 'video', 'person')),
  note text check (length(note) <= 1000),
  source text check (length(source) <= 40),
  consent boolean not null default false,
  consent_text text check (length(consent_text) <= 600),
  calendar_event_id text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint consult_bookings_buyer_answers check (kind = 'general' or (area is not null and timeline is not null and financing is not null))
);
create unique index if not exists consult_bookings_slot on public.consult_bookings (page_id, starts) where status = 'booked';
create index if not exists consult_bookings_owner on public.consult_bookings (owner_id, starts);

alter table public.booking_pages enable row level security;
alter table public.booking_busy enable row level security;
alter table public.consult_bookings enable row level security;

drop policy if exists booking_pages_own on public.booking_pages;
create policy booking_pages_own on public.booking_pages for all to authenticated
  using ((select auth.user_id()) = owner_id) with check ((select auth.user_id()) = owner_id);
drop policy if exists booking_busy_own on public.booking_busy;
create policy booking_busy_own on public.booking_busy for all to authenticated
  using ((select auth.user_id()) = owner_id) with check ((select auth.user_id()) = owner_id);
drop policy if exists consult_bookings_read_own on public.consult_bookings;
create policy consult_bookings_read_own on public.consult_bookings for select to authenticated
  using ((select auth.user_id()) = owner_id);
drop policy if exists consult_bookings_update_own on public.consult_bookings;
create policy consult_bookings_update_own on public.consult_bookings for update to authenticated
  using ((select auth.user_id()) = owner_id) with check ((select auth.user_id()) = owner_id);

revoke all on public.booking_pages, public.booking_busy, public.consult_bookings from anonymous, authenticated;
grant select on public.booking_pages to authenticated;
grant update (published, settings, updated_at) on public.booking_pages to authenticated;
grant select, delete on public.booking_busy to authenticated;
grant insert (starts, ends) on public.booking_busy to authenticated;
grant select on public.consult_bookings to authenticated;
grant update (status, cancelled_by, updated_at) on public.consult_bookings to authenticated;

-- Tables made before general consultations existed
alter table public.consult_bookings add column if not exists kind text not null default 'buyer' check (kind in ('buyer', 'general'));
alter table public.consult_bookings alter column area drop not null, alter column timeline drop not null, alter column financing drop not null;
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'consult_bookings_buyer_answers' and conrelid = 'public.consult_bookings'::regclass) then
    alter table public.consult_bookings add constraint consult_bookings_buyer_answers check (kind = 'general' or (area is not null and timeline is not null and financing is not null));
  end if;
end $$;

-- Every open start time for a page. Internal: only the functions below call it.
create or replace function public.booking_slots(p_page text) returns setof timestamptz
language plpgsql stable security definer set search_path to '' as $f$
declare pg public.booking_pages; s jsonb; tz text; len interval; gap interval; step interval; h jsonb; d date; t timestamp; st timestamptz; en timestamptz; n int; per int;
begin
  select * into pg from public.booking_pages where id = p_page and published;
  if not found or pg.busy_through is null then return; end if;
  s := pg.settings; tz := coalesce(s->>'tz', 'America/Detroit');
  len := make_interval(mins => greatest(15, least(180, coalesce((s->>'len')::int, 45))));
  gap := make_interval(mins => greatest(0, least(120, coalesce((s->>'gap')::int, 15))));
  step := make_interval(mins => greatest(15, least(180, coalesce((s->>'step')::int, 30))));
  per := greatest(1, coalesce((s->>'per_day')::int, 3));
  for d in select g::date from generate_series((now() at time zone tz)::date::timestamp, ((now() at time zone tz)::date + greatest(1, least(60, coalesce((s->>'ahead_d')::int, 21))))::timestamp, interval '1 day') g loop
    h := s->'hours'->(extract(isodow from d)::int::text);
    continue when h is null or jsonb_typeof(h) <> 'array' or jsonb_array_length(h) < 2;
    select count(*) into n from public.consult_bookings b where b.owner_id = pg.owner_id and b.status = 'booked' and (b.starts at time zone tz)::date = d;
    continue when n >= per;
    t := d + (h->>0)::time;
    while t + len <= d + (h->>1)::time loop
      st := t at time zone tz; en := st + len;
      if st >= now() + make_interval(hours => greatest(1, coalesce((s->>'notice_h')::int, 24)))
        and en + gap <= pg.busy_through
        and not exists (select 1 from public.booking_busy b where b.owner_id = pg.owner_id and b.starts < en + gap and b.ends > st - gap)
        and not exists (select 1 from public.consult_bookings b where b.owner_id = pg.owner_id and b.status = 'booked' and b.starts < en + gap and b.ends > st - gap)
      then return next st; end if;
      t := t + step;
    end loop;
  end loop;
end $f$;

create or replace function public.booking_open(p_page text) returns jsonb
language sql stable security definer set search_path to '' as $f$
  select case when p.id is null then jsonb_build_object('open', false) else jsonb_build_object('open', true, 'tz', coalesce(p.settings->>'tz', 'America/Detroit'), 'len', coalesce((p.settings->>'len')::int, 45),
    'slots', coalesce((select jsonb_agg(to_char(x at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"') order by x) from public.booking_slots(p_page) x), '[]'::jsonb)) end
  from (select 1) one left join public.booking_pages p on p.id = p_page and p.published
$f$;

create or replace function public.booking_create(p_page text, p_starts timestamptz, p_data jsonb) returns jsonb
language plpgsql security definer set search_path to '' as $f$
declare pg public.booking_pages; b public.consult_bookings; em text := lower(trim(coalesce(p_data->>'email', ''))); ph text := trim(coalesce(p_data->>'phone', '')); nm text := trim(coalesce(p_data->>'name', '')); gen boolean := coalesce(p_data->>'kind', '') = 'general';
begin
  perform pg_advisory_xact_lock(hashtext('booking:' || p_page));
  select * into pg from public.booking_pages where id = p_page and published;
  if not found then return jsonb_build_object('ok', false, 'why', 'closed'); end if;
  if length(nm) < 2 or em !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' or length(regexp_replace(ph, '\D', '', 'g')) not between 10 and 15
    or (not gen and length(trim(coalesce(p_data->>'area', ''))) < 2) or length(trim(coalesce(p_data->>'motivation', ''))) < 2
  then return jsonb_build_object('ok', false, 'why', 'missing'); end if;
  if exists (select 1 from public.consult_bookings x where x.page_id = p_page and x.status = 'booked' and x.starts > now() and (lower(x.email) = em or right(regexp_replace(x.phone, '\D', '', 'g'), 10) = right(regexp_replace(ph, '\D', '', 'g'), 10)))
  then return jsonb_build_object('ok', false, 'why', 'already'); end if;
  if (select count(*) from public.consult_bookings x where x.page_id = p_page and x.created_at > now() - interval '1 hour') >= 15
  then return jsonb_build_object('ok', false, 'why', 'busy'); end if;
  if not exists (select 1 from public.booking_slots(p_page) x where x = p_starts)
  then return jsonb_build_object('ok', false, 'why', 'taken'); end if;
  insert into public.consult_bookings (page_id, owner_id, starts, ends, name, email, phone, kind, area, motivation, timeline, financing, has_agent, format, note, source, consent, consent_text)
  values (p_page, pg.owner_id, p_starts, p_starts + make_interval(mins => greatest(15, least(180, coalesce((pg.settings->>'len')::int, 45)))), nm, em, ph, case when gen then 'general' else 'buyer' end, nullif(trim(coalesce(p_data->>'area', '')), ''), trim(p_data->>'motivation'),
    case when gen then null else coalesce(p_data->>'timeline', '') end, case when gen then null else coalesce(p_data->>'financing', '') end, coalesce(p_data->>'has_agent', ''), coalesce(p_data->>'format', ''), nullif(trim(coalesce(p_data->>'note', '')), ''),
    nullif(left(regexp_replace(coalesce(p_data->>'source', ''), '[^A-Za-z0-9-]', '', 'g'), 40), ''), coalesce((p_data->>'consent')::boolean, false), case when (p_data->>'consent')::boolean then left(p_data->>'consent_text', 600) end)
  returning * into b;
  return jsonb_build_object('ok', true, 'token', b.token, 'starts', b.starts, 'ends', b.ends, 'format', b.format, 'kind', b.kind);
exception
  when unique_violation then return jsonb_build_object('ok', false, 'why', 'taken');
  when check_violation or invalid_text_representation then return jsonb_build_object('ok', false, 'why', 'missing');
end $f$;

create or replace function public.booking_view(p_token uuid) returns jsonb
language sql stable security definer set search_path to '' as $f$
  select coalesce((select jsonb_build_object('ok', true, 'first', split_part(name, ' ', 1), 'starts', starts, 'ends', ends, 'format', format, 'status', status, 'kind', kind) from public.consult_bookings where token = p_token), '{"ok": false}'::jsonb)
$f$;

create or replace function public.booking_cancel(p_token uuid) returns jsonb
language plpgsql security definer set search_path to '' as $f$
begin
  update public.consult_bookings set status = 'cancelled', cancelled_by = 'buyer', updated_at = now() where token = p_token and status = 'booked' and starts > now();
  return jsonb_build_object('ok', found);
end $f$;

revoke all on function public.booking_slots(text), public.booking_open(text), public.booking_create(text, timestamptz, jsonb), public.booking_view(uuid), public.booking_cancel(uuid) from public;
grant execute on function public.booking_open(text), public.booking_create(text, timestamptz, jsonb), public.booking_view(uuid), public.booking_cancel(uuid) to anonymous, authenticated;
