# Porchside integrations service

Runs on the Porchside server behind Caddy at `https://api.porchsidecrm.com/integrations/`.

- Agents connect Metricool (API token + user ID) and Descript (API token) from Settings → Integrations.
- The page sends the agent's Porchside session token; the service verifies it against Neon Auth's JWKS.
- Keys are checked with the app, encrypted (AES-256-GCM, `INTEGRATIONS_KEY`) and stored in
  `public.integration_secrets`, which only the `porchside_server` database role can read.
- Every 3 hours (and right after connecting) it pulls each agent's scheduled Metricool posts and
  recent Descript projects into `public.social_sync`, which the Social tab reads. It never posts.

- Sierra Interactive: an agent (a Sierra admin, since only admins see the key) pastes the account's API key, and
  optionally one agent's email to bring in only that agent's leads. Every pull reads up to 5,000 active leads,
  newest first, into `social_sync.sierra`, and Import leads in Settings links or adds them. Read only: nothing is
  written to Sierra.

- Every hour it runs `lookup.mjs` for people who connected Tracerfy and turned lookups on: phone lookups for
  1st and 2nd tier people with an address and no number, then a Do Not Call check of each number found. Run
  `../lookup/schema.sql` on the database first. Spending stops at the monthly limit set in Porchside.

- PostGrid calls `/integrations/hooks/postgrid` when a letter or postcard moves. `postgrid.mjs` checks the signature,
  ignores test orders and keeps one row per piece in `public.mail_pieces` (`../mail/schema.sql`), which Porchside reads
  to show mailed, out for delivery and returned on each card. Turn it on with `bash postgrid-setup.sh <commit> <account id>`, which
  runs the install below first and asks for the webhook secret. First Class mail has no "delivered" scan.

Install on the server (as root, after the first setup script and the Lofty relay move, because the
relay script rewrites the Caddyfile):

```
bash install.sh <commit>
```

It asks once for the Neon owner connection string, turns on the limited `porchside_server` login with
a password made on the server, and saves everything in `/etc/porchside-integrations.env` (mode 600).
Losing `INTEGRATIONS_KEY` only means agents reconnect their apps.
