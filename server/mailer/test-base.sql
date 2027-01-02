create role authenticated; create role porchside_server login;
create schema auth; create function auth.user_id() returns text language sql as $$select 'x'$$;
create table public.mail_letters (id uuid primary key default gen_random_uuid(), owner_id text not null, exp_id text, mls_number text, property text not null, owner_name text not null, mail_to text not null, letter text not null, batch text not null,
 status text not null default 'ready' check (status in ('ready','held','approved','mailed','returned','cancelled')), held_why text, provider text, provider_ref text, cost numeric(8,2), mailed_on date, created_at timestamptz not null default now(), updated_at timestamptz not null default now());
alter table public.mail_letters enable row level security;
