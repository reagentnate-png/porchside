# Porchside integrations service

Runs on the Porchside server behind Caddy at `https://api.porchsidecrm.com/integrations/`.

- Agents connect Metricool (API token + user ID) and Descript (API token) from Settings → Integrations.
- The page sends the agent's Porchside session token; the service verifies it against Neon Auth's JWKS.
- Keys are checked with the app, encrypted (AES-256-GCM, `INTEGRATIONS_KEY`) and stored in
  `public.integration_secrets`, which only the `porchside_server` database role can read.
- Every 3 hours (and right after connecting) it pulls each agent's scheduled Metricool posts and
  recent Descript projects into `public.social_sync`, which the Social tab reads. It never posts.

Install on the server (as root, after the first setup script and the Lofty relay move, because the
relay script rewrites the Caddyfile):

```
bash install.sh <commit>
```

It asks once for the Neon owner connection string, turns on the limited `porchside_server` login with
a password made on the server, and saves everything in `/etc/porchside-integrations.env` (mode 600).
Losing `INTEGRATIONS_KEY` only means agents reconnect their apps.
