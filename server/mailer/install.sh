#!/usr/bin/env bash
# Installs the Porchside mailer on the Porchside server. Run as root, after the integrations install.
# Usage: bash install.sh <git commit> [key]   "key" asks for the PostGrid key again, to go from test to live.
# Mails nothing by itself: only letters the owner approved, and only while the owner has sending turned on.
set -euo pipefail
REF="${1:?Pass the git commit to install}"; NEWKEY="${2:-}"
RAW="${MAILER_RAW:-https://raw.githubusercontent.com/reagentnate-png/porchside/$REF/server/mailer}"
API="${MAILER_API:-https://api.postgrid.com/print-mail/v1}"
D="${MAILER_DIR:-/opt/porchside/mailer}"; ENVF="${MAILER_ENV:-/etc/porchside-mailer.env}"; BASE="${MAILER_BASE:-/etc/porchside-integrations.env}"; UNITS="${MAILER_UNITS:-/etc/systemd/system}"
grep -q '^DATABASE_URL=.*porchside_server' "$BASE" 2>/dev/null || { echo "Run the Porchside integrations install first, then this one."; exit 1; }
mkdir -p "$D/cards"
for f in package.json mailer.mjs settings.json letter.html postgrid.mjs; do u="$RAW/$f"; [ "$f" = postgrid.mjs ] && u="${RAW%/mailer}/integrations/$f"; curl -fsSL "$u" -o "$D/$f.new" || { echo "Could not download $f. Nothing was changed."; exit 1; }; done
for f in package.json mailer.mjs settings.json letter.html postgrid.mjs; do mv "$D/$f.new" "$D/$f"; done
for c in $(node -p 'Object.values(JSON.parse(require("fs").readFileSync(process.argv[1])).soi.cards).filter(x=>/^[a-z0-9-]+$/.test(x||"")).join(" ")' "$D/settings.json"); do
  for s in front back; do curl -fsSL "$RAW/cards/$c-$s.html" -o "$D/cards/$c-$s.html"; done; done
(cd "$D" && npm install --omit=dev --no-audit --no-fund >/dev/null 2>&1) || { echo "The database tool didn't install. Run the same command again."; exit 1; }
q() { printf '%s' "$1" | tr -d '"\\\n$`'; }
umask 077
if ! grep -q '^RETURN_LINE1="..*"' "$ENVF" 2>/dev/null; then
  printf "Return address, name: "; read -r N; printf "Street: "; read -r A; printf "City: "; read -r C; printf "State: "; read -r S; printf "ZIP: "; read -r Z
  { grep '^DATABASE_URL=' "$BASE"; printf 'POSTGRID_KEY=""\nLOFTY_API_KEY=""\nRETURN_NAME="%s"\nRETURN_LINE1="%s"\nRETURN_CITY="%s"\nRETURN_STATE="%s"\nRETURN_ZIP="%s"\n' "$(q "$N")" "$(q "$A")" "$(q "$C")" "$(q "${S:-MI}")" "$(q "$Z")"; } > "$ENVF"
fi
if [ "$NEWKEY" = key ] || grep -q '^POSTGRID_KEY=""' "$ENVF"; then
  ok=
  for i in 1 2 3; do
    echo; echo "In PostGrid, open Settings and copy your key."
    printf "Paste the PostGrid key here, then press Enter (it won't show): "; read -rs K; echo
    K="$(printf '%s' "$K" | tr -cd 'A-Za-z0-9_-' | grep -oE '(test|live)_[A-Za-z0-9_-]{8,}' | head -1 || true)"
    if [ -z "$K" ]; then echo "That isn't a PostGrid key. It starts with test_ or live_."; continue; fi
    code="$(printf 'header = "x-api-key: %s"\n' "$K" | curl -sS -K - -o /dev/null -w '%{http_code}' "$API/letters?limit=1" 2>/dev/null || true)"
    if [ "$code" = 200 ]; then ok=1; break; fi
    echo "PostGrid answered $code to that key. Copy it again."
  done
  [ -n "$ok" ] || { echo "That was the third try. No key was saved. Run the same command again."; exit 1; }
  { grep -v '^POSTGRID_KEY=' "$ENVF"; printf 'POSTGRID_KEY="%s"\n' "$K"; } > "$ENVF.new"; mv "$ENVF.new" "$ENVF"; unset K
  echo "Key saved."
fi
chmod 600 "$ENVF"; umask 022
chown -R porchside:porchside "$D"
unit() { cat > "$UNITS/$1.service" <<U
[Unit]
Description=Porchside mailer ($2)
After=network-online.target
[Service]
Type=oneshot
User=porchside
WorkingDirectory=$D
EnvironmentFile=$ENVF
ExecStart=/usr/bin/env node mailer.mjs $2
NoNewPrivileges=true
ProtectSystem=strict
ProtectHome=true
PrivateTmp=true
U
}
unit porchside-mailer run; unit porchside-mailer-proof "proof 1"
cat > "$UNITS/porchside-mailer.timer" <<'U'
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
if grep -q '^POSTGRID_KEY="test_' "$ENVF"; then
  systemctl disable --now porchside-mailer.timer >/dev/null 2>&1 || true
  echo "Test key: nothing can mail. Making one sample letter."
  systemctl start porchside-mailer-proof || true; journalctl -u porchside-mailer-proof -n 12 --no-pager -o cat
else
  systemctl enable --now porchside-mailer.timer >/dev/null; systemctl start porchside-mailer || true
  echo "Live key. Checks the queue every hour: $(systemctl is-active porchside-mailer.timer)"; journalctl -u porchside-mailer -n 20 --no-pager -o cat
fi
