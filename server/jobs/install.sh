#!/usr/bin/env bash
# Installs the four scheduled jobs on the Porchside server. Run as root, after the integrations install.
# Usage: bash install.sh <git commit> <Porchside account id>
# Needs JOBS_EMAIL, OWNER_NAME, TRACKER_SHEET, RECEIPTS_SHEET and LOFTY_SHEET set on the first run.
# Jobs start in shadow mode (LIVE=0): they print what they would do and write nothing.
set -euo pipefail
REF="${1:?Pass the git commit to install}"; OWNER="${2:?Pass the Porchside account id}"
RAW="https://raw.githubusercontent.com/reagentnate-png/porchside/$REF/server/jobs"
D=/opt/porchside/jobs; ENVF=/etc/porchside-jobs.env; DATA=/var/lib/porchside-jobs
[ -s /etc/porchside-integrations.env ] || { echo "Run the Porchside integrations install first."; exit 1; }
mkdir -p "$D" "$DATA"
for f in package.json google.mjs jobs.mjs gridwise.mjs connect.mjs; do curl -fsSL "$RAW/$f" -o "$D/$f" || { echo "Could not download $f"; exit 1; }; done
cd "$D"; npm install --omit=dev --no-audit --no-fund >/tmp/porchside-jobs-npm.log 2>&1 || { tail -5 /tmp/porchside-jobs-npm.log; exit 1; }
if [ ! -s "$ENVF" ]; then
  # Everything but the Google key comes in with the command, so only the key has to be pasted.
  : "${JOBS_EMAIL:?}" "${OWNER_NAME:?}" "${TRACKER_SHEET:?}" "${RECEIPTS_SHEET:?}" "${LOFTY_SHEET:?}"
  clean() { printf '%s' "$1" | sed $'s/\x1b\\[20[01]~//g' | tr -d "[:space:][:cntrl:]\"'"; }
  printf 'Paste the Google client ID, then press Enter: '; IFS= read -r CID; CID="$(clean "$CID")"
  printf "Paste the Google client secret, then press Enter (it won't show): "; IFS= read -rs CSEC; echo; CSEC="$(clean "$CSEC")"
  case "$CID" in *.apps.googleusercontent.com) ;; *) echo "That isn't a Google client ID. Run the same command again."; exit 1;; esac
  [ "${#CSEC}" -ge 20 ] || { echo "That's too short to be the client secret. Run the same command again."; exit 1; }
  umask 077
  { grep '^DATABASE_URL=' /etc/porchside-integrations.env
    printf 'GOOGLE_CLIENT_ID=%s\nGOOGLE_CLIENT_SECRET=%s\nJOBS_EMAIL=%s\nPORCHSIDE_OWNER_ID=%s\nOWNER_NAME="%s"\nTRACKER_SHEET=%s\nRECEIPTS_SHEET=%s\nLOFTY_SHEET=%s\nTOKEN_FILE=%s/token.json\nLIVE=0\n' \
      "$CID" "$CSEC" "$JOBS_EMAIL" "$OWNER" "$OWNER_NAME" "$TRACKER_SHEET" "$RECEIPTS_SHEET" "$LOFTY_SHEET" "$DATA"; } > "$ENVF"
  unset CSEC
fi
chown -R porchside:porchside "$D" "$DATA"; chmod 700 "$DATA"
cat > /etc/systemd/system/porchside-job@.service <<'UNIT'
[Unit]
Description=Porchside job %i
After=network-online.target
[Service]
Type=oneshot
User=porchside
WorkingDirectory=/opt/porchside/jobs
EnvironmentFile=/etc/porchside-jobs.env
ExecStart=/usr/bin/node jobs.mjs %i
NoNewPrivileges=true
ProtectSystem=strict
ProtectHome=true
PrivateTmp=true
UNIT
while IFS='|' read -r name when; do
  printf '[Unit]\nDescription=Porchside job %s\n[Timer]\nOnCalendar=%s America/Detroit\nPersistent=true\n[Install]\nWantedBy=timers.target\n' "$name" "$when" > "/etc/systemd/system/porchside-job@$name.timer"
done <<'TIMES'
tracker|*-*-* 06:50
expireds|*-*-* 08:33
receipts|Fri *-*-* 12:40
missing|Sun *-*-* 20:47
TIMES
CF=/etc/caddy/Caddyfile
cp "$CF" "$CF.bak.$(date +%s)"
grep -q 'handle /jobs/\*' "$CF" || sed -i '/^api\.porchsidecrm\.com *{/a\  handle /jobs/* {\n    reverse_proxy 127.0.0.1:3017\n  }' "$CF"
# 3004 belongs to another service on this server: point only the /jobs block at 3017
sed -i '/handle \/jobs\/\*/,/}/ s/127\.0\.0\.1:[0-9]*/127.0.0.1:3017/' "$CF"
caddy validate --config "$CF" --adapter caddyfile >/dev/null 2>&1 || { cp "$(ls -t $CF.bak.* | head -1)" "$CF"; echo "The web setup didn't check out; put the old one back."; exit 1; }
systemctl reload caddy
systemctl daemon-reload
[ -s "$DATA/token.json" ] || (set -a; . "$ENVF"; set +a; runuser -u porchside -- node connect.mjs)
for n in tracker expireds receipts missing; do systemctl enable --now "porchside-job@$n.timer"; done
echo "---- RESULTS (shadow run, nothing written) ----"
for n in expireds receipts tracker missing; do echo "== $n"; systemctl start "porchside-job@$n" || true; journalctl -u "porchside-job@$n" -n 12 --no-pager -o cat; done
