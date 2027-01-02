-- The letter queue. Letters wait here as "ready" until their owner reads and approves them in Porchside.
-- Approved letters are released by the mailer on the owner's server, in order, while there is money for them.
-- Needs mail_letters and mail_batches. Safe to run again.
alter table public.mail_letters
  add column if not exists prio smallint not null default 5,
  add column if not exists good_until date;
comment on column public.mail_letters.prio is '0 is first: the owner moved it up. 1 to 9 within its kind, 5 is normal.';
comment on column public.mail_letters.good_until is 'Last day this may go out. Expired listings: 7 days after the last MLS check. Birthdays and anniversaries: last day it still arrives in time.';
create table if not exists public.mail_settings (
  owner_id text primary key,
  auto_on boolean not null default false,
  month_cap numeric(8,2) not null default 250 check (month_cap between 0 and 5000),
  price_letter numeric(6,3) not null default 1.219 check (price_letter > 0),
  price_postcard numeric(6,3) not null default 0.902 check (price_postcard > 0),
  updated_at timestamptz not null default now());
-- Money put into the mail wallet (plus) and mail ordered outside the queue (minus). The mail service has no balance to read.
create table if not exists public.mail_funds (
  id bigint generated always as identity primary key,
  owner_id text not null,
  amount numeric(8,2) not null check (amount <> 0 and amount between -5000 and 5000),
  note text not null default '',
  created_at timestamptz not null default now());
alter table public.mail_settings enable row level security;
alter table public.mail_funds enable row level security;
revoke all on public.mail_settings, public.mail_funds from public, authenticated;
grant select on public.mail_settings, public.mail_funds, public.mail_batches to authenticated;
grant select on public.mail_settings, public.mail_funds to porchside_server;
drop policy if exists mail_settings_own on public.mail_settings; create policy mail_settings_own on public.mail_settings for select to authenticated using ((select auth.user_id()) = owner_id);
drop policy if exists mail_funds_own on public.mail_funds; create policy mail_funds_own on public.mail_funds for select to authenticated using ((select auth.user_id()) = owner_id);
drop policy if exists mail_batches_own on public.mail_batches; create policy mail_batches_own on public.mail_batches for select to authenticated using ((select auth.user_id()) = owner_id);
drop policy if exists mail_settings_server on public.mail_settings; create policy mail_settings_server on public.mail_settings for select to porchside_server using (true);
drop policy if exists mail_funds_server on public.mail_funds; create policy mail_funds_server on public.mail_funds for select to porchside_server using (true);

-- A yes covers exactly the letters on the page: if the count or the total differs, nothing is approved.
create or replace function public.mail_queue_approve(p_batch text, p_pieces int, p_total numeric) returns int
language plpgsql security definer set search_path = '' as $$
declare me text := auth.user_id(); n int; t numeric; s public.mail_settings;
begin
  if me is null then raise exception 'Sign in first'; end if;
  insert into public.mail_settings (owner_id) values (me) on conflict do nothing;
  select * into s from public.mail_settings where owner_id = me;
  perform 1 from public.mail_letters where owner_id = me and batch = p_batch for update;
  select count(*), coalesce(sum(case when kind = 'postcard' then s.price_postcard else s.price_letter end), 0) into n, t
    from (select distinct on (piece_id) piece_id, kind from public.mail_letters where owner_id = me and batch = p_batch and status = 'ready' and piece_id is not null and recipient is not null) q;
  if n = 0 or n <> p_pieces or abs(t - p_total) > 0.01 then raise exception 'These letters changed since you opened them. Read them again.'; end if;
  update public.mail_letters set status = 'approved', updated_at = now() where owner_id = me and batch = p_batch and status = 'ready' and piece_id is not null and recipient is not null;
  insert into public.mail_batches (owner_id, batch, approved_pieces, approved_total)
    select me, p_batch, count(*), ceil(sum(case when kind = 'postcard' then s.price_postcard else s.price_letter end) * 100) / 100
    from (select distinct on (piece_id) piece_id, kind from public.mail_letters where owner_id = me and batch = p_batch and status in ('approved','sending','mailed','returned') and piece_id is not null) q
    on conflict (owner_id, batch) do update set approved_pieces = excluded.approved_pieces, approved_total = excluded.approved_total, approved_at = now();
  return n;
end $$;
create or replace function public.mail_queue_change(p_piece uuid, p_do text) returns int
language plpgsql security definer set search_path = '' as $$
declare me text := auth.user_id(); n int;
begin
  if me is null then raise exception 'Sign in first'; end if;
  if p_do = 'off' then update public.mail_letters set status = 'held', held_why = 'You took it out', updated_at = now() where owner_id = me and piece_id = p_piece and status in ('ready','approved');
  elsif p_do = 'first' then update public.mail_letters set prio = 0, updated_at = now() where owner_id = me and piece_id = p_piece and status in ('ready','approved');
  elsif p_do = 'normal' then update public.mail_letters set prio = 5, updated_at = now() where owner_id = me and piece_id = p_piece and status in ('ready','approved');
  elsif p_do = 'back' then update public.mail_letters set status = 'ready', held_why = null, updated_at = now() where owner_id = me and piece_id = p_piece and status = 'held' and held_why = 'You took it out';
  else raise exception 'Unknown change'; end if;
  get diagnostics n = row_count; return n;
end $$;
-- Takes out every letter of a batch that hasn't gone yet.
create or replace function public.mail_queue_skip(p_batch text) returns int
language plpgsql security definer set search_path = '' as $$
declare me text := auth.user_id(); n int;
begin
  if me is null then raise exception 'Sign in first'; end if;
  update public.mail_letters set status = 'held', held_why = 'You took it out', updated_at = now() where owner_id = me and batch = p_batch and status = 'ready' and piece_id is not null;
  get diagnostics n = row_count; return n;
end $$;
create or replace function public.mail_queue_settings(p_auto boolean, p_cap numeric) returns void
language plpgsql security definer set search_path = '' as $$
declare me text := auth.user_id();
begin
  if me is null then raise exception 'Sign in first'; end if;
  insert into public.mail_settings (owner_id) values (me) on conflict do nothing;
  update public.mail_settings set auto_on = coalesce(p_auto, auto_on), month_cap = coalesce(p_cap, month_cap), updated_at = now() where owner_id = me;
end $$;
create or replace function public.mail_queue_funds(p_amount numeric) returns void
language plpgsql security definer set search_path = '' as $$
declare me text := auth.user_id();
begin
  if me is null then raise exception 'Sign in first'; end if;
  insert into public.mail_funds (owner_id, amount, note) values (me, p_amount, 'Added in Porchside');
end $$;
revoke all on function public.mail_queue_approve(text, int, numeric), public.mail_queue_change(uuid, text), public.mail_queue_skip(text), public.mail_queue_settings(boolean, numeric), public.mail_queue_funds(numeric) from public;
grant execute on function public.mail_queue_approve(text, int, numeric), public.mail_queue_change(uuid, text), public.mail_queue_skip(text), public.mail_queue_settings(boolean, numeric), public.mail_queue_funds(numeric) to authenticated;

-- Returned mail. The post office doesn't scan every letter it sends back, so the owner can mark one that reached their mailbox.
-- "ok" means the address is right after all: the mailer may use it again.
alter table public.mail_pieces add column if not exists address_ok boolean not null default false;
create or replace function public.mail_piece_mark(p_order text, p_do text) returns int
language plpgsql security definer set search_path = '' as $$
declare me text := auth.user_id(); n int;
begin
  if me is null then raise exception 'Sign in first'; end if;
  if p_do = 'returned' then
    update public.mail_pieces set imb_status = 'returned_to_sender', imb_on = (now() at time zone 'America/Detroit')::date, address_ok = false, updated_at = now()
      where owner_id = me and order_id = p_order and status <> 'cancelled' and imb_status is distinct from 'returned_to_sender';
    get diagnostics n = row_count;
    update public.mail_letters set status = 'returned', updated_at = now() where owner_id = me and provider_ref = p_order and status = 'mailed';
  elsif p_do = 'ok' then
    update public.mail_pieces set address_ok = true, updated_at = now() where owner_id = me and order_id = p_order; get diagnostics n = row_count;
  else raise exception 'Unknown change'; end if;
  return n;
end $$;
revoke all on function public.mail_piece_mark(text, text) from public;
grant execute on function public.mail_piece_mark(text, text) to authenticated;
