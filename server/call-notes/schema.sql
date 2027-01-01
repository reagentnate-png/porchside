-- Voice call notes: one row per call. The helper inserts as the database owner; the signed-in person reads and files their own.
create table if not exists public.call_notes (
  id uuid primary key default gen_random_uuid(),
  owner_id text not null,
  target_type text not null default 'contact' check (target_type in ('contact','expired')),
  target_id text not null default '',
  maybe_ids jsonb not null default '[]'::jsonb,
  heard_name text not null default '' check (length(heard_name) <= 120),
  happened_on date not null,
  kind text not null default 'call' check (kind in ('call','text','meeting','f2f')),
  outcome text not null default 'conv' check (outcome in ('conv','appt','vm','noans','bad','sent')),
  note text not null default '' check (length(note) <= 2000),
  next_step text not null default '' check (length(next_step) <= 300),
  next_on date,
  status text not null default 'open' check (status in ('open','done','removed')),
  created_at timestamptz not null default now()
);
create index if not exists call_notes_owner on public.call_notes (owner_id, created_at desc);
alter table public.call_notes enable row level security;
create policy call_notes_read_own on public.call_notes for select to authenticated using ((select auth.user_id()) = owner_id);
create policy call_notes_update_own on public.call_notes for update to authenticated using ((select auth.user_id()) = owner_id) with check ((select auth.user_id()) = owner_id);
revoke all on public.call_notes from anonymous, authenticated;
grant select on public.call_notes to authenticated;
grant update (target_type, target_id, status) on public.call_notes to authenticated;
