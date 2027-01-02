#!/usr/bin/env bash
# Installs Porchside's integrations service on the Porchside server.
# Run as root after the first setup script (Node 22 + Caddy) and the Lofty relay move.
# Usage: bash install.sh <git commit>
set -euo pipefail
REF="${1:?Pass the git commit to install}"
RAW="https://raw.githubusercontent.com/reagentnate-png/porchside/$REF/server/integrations"
D=/opt/porchside/integrations
ENVF=/etc/porchside-integrations.env

command -v node >/dev/null || { echo "Node isn't installed yet. Run the first setup block, then this one."; exit 1; }
command -v caddy >/dev/null || { echo "Caddy isn't installed yet. Run the first setup block, then this one."; exit 1; }
id porchside >/dev/null 2>&1 || { echo "The porchside user is missing. Run the first setup block, then this one."; exit 1; }

mkdir -p "$D"
for f in package.json index.mjs crypto.mjs apps.mjs lookup.mjs postgrid.mjs login.mjs; do
  curl -fsSL "$RAW/$f" -o "$D/$f" || { echo "Could not download $f"; exit 1; }
done
cd "$D"
npm install --omit=dev --no-audit --no-fund >/tmp/porchside-npm.log 2>&1 && [ -d node_modules/pg ] && [ -d node_modules/jose ] \
  || { echo "The server couldn't install its two add-ons. Its last lines:"; tail -5 /tmp/porchside-npm.log; exit 1; }
echo "Integrations code installed."

if [ ! -s "$ENVF" ]; then
  # Asks for the connection string (hidden), up to 3 times, and says what's wrong in plain words.
  LIMITED_URL=$(node login.mjs) || exit 1
  umask 077
  printf 'DATABASE_URL=%s\nINTEGRATIONS_KEY=%s\nNEON_AUTH_BASE_URL=%s\nALLOWED_ORIGINS=%s\nPORT=3003\nPULL_EVERY_MINUTES=180\n' \
    "$LIMITED_URL" "$(openssl rand -base64 32)" \
    "https://ep-noisy-lake-bnma799m.neonauth.c-10.us-east-2.aws.neon.tech/neondb/auth" \
    "https://porchsidecrm.com,https://www.porchsidecrm.com" > "$ENVF"
  unset LIMITED_URL
  echo "Database login and encryption key saved on this server only."
fi

chown -R porchside:porchside "$D"
cat > /etc/systemd/system/porchside-integrations.service <<'EOF'
[Unit]
Description=Porchside integrations
After=network-online.target
[Service]
User=porchside
WorkingDirectory=/opt/porchside/integrations
EnvironmentFile=/etc/porchside-integrations.env
ExecStart=/usr/bin/node index.mjs
Restart=always
NoNewPrivileges=true
ProtectSystem=strict
ProtectHome=true
PrivateTmp=true
[Install]
WantedBy=multi-user.target
EOF

# Route /integrations/* on api.porchsidecrm.com to this service, keeping every other route as it is.
CF=/etc/caddy/Caddyfile
if ! grep -q 'handle /integrations/\*' "$CF"; then
  cp "$CF" "$CF.bak.$(date +%s)"
  node -e '
    const fs = require("fs"), f = process.argv[1], s = fs.readFileSync(f, "utf8");
    const out = s.replace(/^(api\.porchsidecrm\.com\s*\{\s*\n)/m, "$1  handle /integrations/* {\n    reverse_proxy 127.0.0.1:3003\n  }\n");
    if (out === s) { console.error("Could not find the api.porchsidecrm.com block in the Caddyfile"); process.exit(1); }
    fs.writeFileSync(f, out);
  ' "$CF"
fi
caddy validate --config "$CF" --adapter caddyfile >/dev/null 2>&1 || { echo "The Caddy setup didn't check out; putting the old one back."; cp "$(ls -t $CF.bak.* | head -1)" "$CF"; exit 1; }

systemctl daemon-reload
systemctl enable --now porchside-integrations
systemctl restart porchside-integrations
systemctl reload caddy
sleep 4
echo "---- RESULTS ----"
systemctl is-active porchside-integrations
curl -s https://api.porchsidecrm.com/integrations/health; echo
