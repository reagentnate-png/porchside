-- Mail sent through PostGrid, one row per letter or postcard, kept current by PostGrid's webhook
-- (server/integrations/postgrid.mjs). Porchside reads it and puts each piece on the person's card.
-- Safe to run again.
create table if not exists public.mail_pieces (
  owner_id text not null,
  order_id text not null,
  kind text not null check (kind in ('letter', 'postcard')),
  status text not null,
  imb_status text,
  imb_on date,
  to_name text not null default '',
  to_address text not null default '',
  description text not null default '',
  mailed_on date,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (owner_id, order_id)
);
-- PostGrid can send the same update twice, or an older one late. A piece only ever moves forward.
create or replace function public.mail_rank(s text) returns int language sql immutable set search_path = '' as $$
  select case s when 'ready' then 0 when 'printing' then 1 when 'processed_for_delivery' then 2 when 'completed' then 3 when 'cancelled' then 4
    when 'entered_mail_stream' then 1 when 'out_for_delivery' then 2 when 'returned_to_sender' then 3 else -1 end $$;
alter table public.mail_pieces enable row level security;
revoke all on public.mail_pieces from authenticated;
grant select on public.mail_pieces to authenticated;
grant select, insert, update on public.mail_pieces to porchside_server;
grant execute on function public.mail_rank(text) to porchside_server;
drop policy if exists mail_pieces_read_own on public.mail_pieces;
drop policy if exists mail_pieces_server on public.mail_pieces;
create policy mail_pieces_read_own on public.mail_pieces for select to authenticated using ((select auth.user_id()) = owner_id);
create policy mail_pieces_server on public.mail_pieces for all to porchside_server using (true) with check (true);
