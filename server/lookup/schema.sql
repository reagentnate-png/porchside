-- Automatic contact lookups (Tracerfy). Run once, as the database owner. Safe to run twice.
-- Off until the signed-in person turns it on. The monthly limit is enforced here, not only in the service.
create table if not exists public.lookup_settings (
  owner_id text primary key,
  is_on boolean not null default false,
  monthly_cap numeric(6,2) not null default 20 check (monthly_cap between 0 and 200),
  skip_ids text[] not null default '{}',     -- contacts never to look up
  skip_words text[] not null default '{}',   -- nobody whose name or address holds one of these
  updated_at timestamptz not null default now()
);
-- One row per paid request, written before the request goes out. No names or addresses in it.
create table if not exists public.lookup_log (
  id uuid primary key default gen_random_uuid(),
  owner_id text not null,
  kind text not null check (kind in ('trace','dnc')),
  contact_id text not null default '',
  ref text not null,                          -- fingerprint of the address (trace) or the number (dnc)
  status text not null default 'sending' check (status in ('sending','waiting','found','none','failed','held')),
  queue_id text,
  max_cost numeric(8,4) not null check (max_cost > 0),
  cost numeric(8,4),
  detail text not null default '' check (length(detail) <= 200),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists lookup_log_owner on public.lookup_log (owner_id, created_at desc);

-- Anything not finished counts at its full price.
create or replace function public.lookup_spent(p_owner text) returns numeric language sql stable set search_path = '' as $$
  select coalesce(sum(case when status in ('sending','waiting','held') then greatest(max_cost, coalesce(cost, 0)) else coalesce(cost, 0) end), 0)
  from public.lookup_log where owner_id = p_owner
    and created_at >= (date_trunc('month', now() at time zone 'America/Detroit') at time zone 'America/Detroit')
$$;
create or replace function public.lookup_guard() returns trigger language plpgsql security definer set search_path = '' as $$
declare s public.lookup_settings;
begin
  select * into s from public.lookup_settings where owner_id = new.owner_id for update;  -- one at a time per person
  if not found or not s.is_on then raise exception 'lookups are off'; end if;
  new.created_at := now(); new.status := 'sending'; new.cost := null;
  if public.lookup_spent(new.owner_id) + new.max_cost > s.monthly_cap then raise exception 'monthly limit reached'; end if;
  return new;
end $$;
drop trigger if exists lookup_guard on public.lookup_log;
create trigger lookup_guard before insert on public.lookup_log for each row execute function public.lookup_guard();

-- The only view the server gets of anyone's contacts: 1st and 2nd tier people who have an address and no number.
create or replace function public.lookup_due(p_owner text)
returns table (contact_id text, first text, last text, address text) language sql stable security definer set search_path = '' as $$
  with s as (select * from public.lookup_settings where owner_id = p_owner and is_on),
  c as (select x.c from public.workspaces w join s on s.owner_id = w.user_id, jsonb_array_elements(w.data->'contacts') x(c)),
  p as (select c->>'id' id, trim(c->>'first') f, trim(c->>'last') l, c->>'tier' tier,
      coalesce(nullif(trim(c->>'address'), ''), (select g.value from public.contact_suggestions g where g.owner_id = p_owner and g.contact_id = c->>'id' and g.field = 'address' and g.status = 'open' order by g.found_at desc limit 1)) a
    from c where c->>'tier' in ('1st','2nd') and coalesce(trim(c->>'phone'), '') = '' and coalesce(c->>'dnc', 'false') <> 'true'
      and jsonb_typeof(c->'paused') is distinct from 'object' and coalesce(c->>'tags', '') !~* '(^|,)\s*(referral|vendor) partner\s*(,|$)')
  select p.id, p.f, p.l, p.a from p, s
  where p.a is not null and p.f <> '' and p.l <> '' and not p.id = any (s.skip_ids)
    and not exists (select 1 from unnest(s.skip_words) k where length(k) > 2 and position(lower(k) in lower(p.f || ' ' || p.l || ' ' || p.a)) > 0)
    and not exists (select 1 from public.contact_suggestions g where g.owner_id = p_owner and g.contact_id = p.id and g.field = 'phone' and g.status = 'open')
  order by p.tier, p.id
$$;

alter table public.lookup_settings enable row level security;
alter table public.lookup_log enable row level security;
revoke all on public.lookup_settings, public.lookup_log from public, anonymous, authenticated;
revoke all on function public.lookup_due(text), public.lookup_guard(), public.lookup_spent(text) from public, anonymous, authenticated;
grant select on public.lookup_settings, public.lookup_log to authenticated;
grant insert (owner_id, is_on, monthly_cap, updated_at), update (is_on, monthly_cap, updated_at) on public.lookup_settings to authenticated;
grant select on public.lookup_settings to porchside_server;
grant select, insert on public.lookup_log to porchside_server;
grant update (status, queue_id, cost, detail, updated_at) on public.lookup_log to porchside_server;
grant execute on function public.lookup_due(text), public.lookup_spent(text) to porchside_server;
grant select, insert on public.contact_suggestions to porchside_server;
revoke insert, update on public.dnc_results from porchside_server;
grant select on public.dnc_results to porchside_server;  -- an older lookup.mjs names it; no policy, so it sees no rows
do $$ begin
  drop policy if exists lookup_settings_read_own on public.lookup_settings;
  drop policy if exists lookup_settings_add_own on public.lookup_settings;
  drop policy if exists lookup_settings_change_own on public.lookup_settings;
  drop policy if exists lookup_settings_server on public.lookup_settings;
  drop policy if exists lookup_log_read_own on public.lookup_log;
  drop policy if exists lookup_log_server on public.lookup_log;
  drop policy if exists contact_suggestions_server_read on public.contact_suggestions;
  drop policy if exists contact_suggestions_server_add on public.contact_suggestions;
  drop policy if exists dnc_results_server on public.dnc_results;
end $$;
create policy lookup_settings_read_own on public.lookup_settings for select to authenticated using ((select auth.user_id()) = owner_id);
create policy lookup_settings_add_own on public.lookup_settings for insert to authenticated with check ((select auth.user_id()) = owner_id);
create policy lookup_settings_change_own on public.lookup_settings for update to authenticated using ((select auth.user_id()) = owner_id) with check ((select auth.user_id()) = owner_id);
create policy lookup_settings_server on public.lookup_settings for select to porchside_server using (true);
create policy lookup_log_read_own on public.lookup_log for select to authenticated using ((select auth.user_id()) = owner_id);
create policy lookup_log_server on public.lookup_log for all to porchside_server using (true) with check (true);
-- No read policy on purpose: the server can add a number it found and can't read any. That also keeps an older
-- lookup.mjs from finding numbers to send for a paid Do Not Call check.
create policy contact_suggestions_server_add on public.contact_suggestions for insert to porchside_server with check (status = 'open' and source like 'Tracerfy%');
