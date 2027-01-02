-- Run once, as the Neon owner, when Nate's PostGrid account is open. Safe to run twice.
alter table public.mail_letters
  add column if not exists kind text not null default 'letter',
  add column if not exists mail_group text not null default 'expired' check (mail_group in ('expired','soi','birthday','anniversary')),
  add column if not exists piece_id uuid,
  add column if not exists recipient jsonb,
  add column if not exists vars jsonb,
  add column if not exists lead_id text,
  add column if not exists send_on date,
  add column if not exists sending_at timestamptz;
alter table public.mail_letters drop constraint if exists mail_letters_status_check;
alter table public.mail_letters add constraint mail_letters_status_check
  check (status in ('ready','held','approved','sending','mailed','returned','cancelled'));
create unique index if not exists mail_letters_one_card on public.mail_letters (owner_id, letter, lead_id) where lead_id is not null;
-- One row per yes: how many pieces and how many dollars Nate agreed to.
create table if not exists public.mail_batches (
  owner_id text not null, batch text not null,
  approved_pieces int not null check (approved_pieces > 0),
  approved_total numeric(8,2) not null check (approved_total > 0),
  approved_at timestamptz not null default now(),
  primary key (owner_id, batch));
alter table public.mail_batches enable row level security;
-- Nate reviews every letter before it mails. A yes covers the exact letter he read: if anything on an
-- approved letter changes afterwards, it goes back to waiting for his review.
create or replace function public.mail_letters_recheck() returns trigger language plpgsql as $$
begin
  if old.status = 'approved' and new.status in ('approved','sending')
     and (new.recipient, new.vars, new.kind, new.letter, new.batch, new.piece_id) is distinct from (old.recipient, old.vars, old.kind, old.letter, old.batch, old.piece_id)
  then new.status := 'ready'; end if;
  return new;
end $$;
drop trigger if exists mail_letters_recheck on public.mail_letters;
create trigger mail_letters_recheck before update on public.mail_letters for each row execute function public.mail_letters_recheck();
-- The server's limited login can work the queue. It can't write a yes.
grant select, insert, update on public.mail_letters to porchside_server;
grant select on public.mail_batches to porchside_server;
drop policy if exists mail_letters_server on public.mail_letters;
create policy mail_letters_server on public.mail_letters for all to porchside_server using (true) with check (true);
drop policy if exists mail_letters_server_insert on public.mail_letters;
-- New rows from the server can only be waiting or held, never approved.
create policy mail_letters_server_insert on public.mail_letters as restrictive for insert to porchside_server with check (status in ('ready','held'));
drop policy if exists mail_batches_server on public.mail_batches;
create policy mail_batches_server on public.mail_batches for select to porchside_server using (true);
