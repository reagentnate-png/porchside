#!/usr/bin/env bash
# Installs the Porchside mailer on the Porchside server. Run as root, after the integrations install.
# Usage: bash install.sh <git commit>   Mails nothing by itself: only batches with Nate's yes go out.
set -euo pipefail
REF="${1:?Pass the git commit to install}"
RAW="https://raw.githubusercontent.com/reagentnate-png/porchside/$REF/server/mailer"
D=/opt/porchside/mailer; ENVF=/etc/porchside-mailer.env
[ -s /etc/porchside-integrations.env ] || { echo "Run the Porchside integrations install first, then this one."; exit 1; }
mkdir -p "$D/cards"
for f in package.json mailer.mjs settings.json letter.html; do curl -fsSL "$RAW/$f" -o "$D/$f" || { echo "Could not download $f"; exit 1; }; done
for c in $(node -p 'Object.values(JSON.parse(require("fs").readFileSync(process.argv[1])).soi.cards).filter(x=>/^[a-z0-9-]+$/.test(x||"")).join(" ")' "$D/settings.json"); do
  for s in front back; do curl -fsSL "$RAW/cards/$c-$s.html" -o "$D/cards/$c-$s.html"; done; done
cd "$D" && npm install --omit=dev --no-audit --no-fund >/dev/null 2>&1
if [ ! -s "$ENVF" ]; then
  echo "In PostGrid, open Settings and copy your key. Start with the test key."
  printf "Paste the PostGrid key, then press Enter (it won't show): "; read -rs K; echo
  printf "Paste your Lofty API key for the SOI postcards, or press Enter to skip (it won't show): "; read -rs L; echo
  printf "Return address, name: "; read -r N; printf "Street: "; read -r A; printf "City: "; read -r C; printf "State (MI): "; read -r S; printf "ZIP: "; read -r Z
  q() { printf '%s' "$1" | tr -d '"\\\n'; }
  umask 077
  { grep '^DATABASE_URL=' /etc/porchside-integrations.env; printf 'POSTGRID_KEY="%s"\nLOFTY_API_KEY="%s"\nRETURN_NAME="%s"\nRETURN_LINE1="%s"\nRETURN_CITY="%s"\nRETURN_STATE="%s"\nRETURN_ZIP="%s"\n' \
    "$(q "$K")" "$(q "$L")" "$(q "$N")" "$(q "$A")" "$(q "$C")" "$(q "${S:-MI}")" "$(q "$Z")"; } > "$ENVF"
  unset K L
fi
chown -R porchside:porchside "$D"
unit() { cat > "/etc/systemd/system/$1.service" <<U
[Unit]
Description=Porchside mailer ($2)
After=network-online.target
[Service]
Type=oneshot
User=porchside
WorkingDirectory=$D
EnvironmentFile=$ENVF
ExecStart=/usr/bin/node mailer.mjs $2
NoNewPrivileges=true
ProtectSystem=strict
ProtectHome=true
PrivateTmp=true
U
}
unit porchside-mailer run; unit porchside-mailer-proof "proof 1"
cat > /etc/systemd/system/porchside-mailer.timer <<'U'
[Unit]
Description=Porchside mailer, hourly
[Timer]
OnCalendar=hourly
RandomizedDelaySec=120
Persistent=true
[Install]
WantedBy=timers.target
U
systemctl daemon-reload
echo "---- RESULTS ----"
if grep -q '^POSTGRID_KEY="test_' "$ENVF"; then systemctl start porchside-mailer-proof || true; journalctl -u porchside-mailer-proof -n 12 --no-pager -o cat
else systemctl enable --now porchside-mailer.timer; systemctl is-active porchside-mailer.timer; fi
