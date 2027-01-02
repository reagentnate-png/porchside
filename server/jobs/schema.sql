-- Lets the server's limited login read one person's Porchside record, for the jobs. Run as the owner:
--   psql -v owner=<account id> -f schema.sql
grant select on public.workspaces to porchside_server;
drop policy if exists workspaces_server_read on public.workspaces;
create policy workspaces_server_read on public.workspaces for select to porchside_server using (user_id::text = :'owner');
drop policy if exists contact_suggestions_server_read on public.contact_suggestions;
create policy contact_suggestions_server_read on public.contact_suggestions for select to porchside_server using (owner_id::text = :'owner');
