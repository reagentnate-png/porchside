-- Do Not Call check results: one row per number. The helper loads a check service's file as the database owner; the signed-in person reads their own.
create table if not exists public.dnc_results (
  owner_id text not null,
  phone text not null check (phone ~ '^[0-9]{10}$'),
  on_list boolean not null,
  checked_on date not null,
  source text not null default '' check (length(source) <= 60),
  created_at timestamptz not null default now(),
  primary key (owner_id, phone)
);
alter table public.dnc_results enable row level security;
create policy dnc_results_read_own on public.dnc_results for select to authenticated using ((select auth.user_id()) = owner_id);
revoke all on public.dnc_results from anonymous, authenticated;
grant select on public.dnc_results to authenticated;
