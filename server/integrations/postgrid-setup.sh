#!/usr/bin/env bash
# Turns on PostGrid's letter updates on the Porchside server. Run as root. Safe to run again.
# Usage: bash postgrid-setup.sh <git commit> <Porchside account id the letters belong to>
set -euo pipefail
REF="${1:?Pass the git commit to install}"; OWNER="${2:?Pass the Porchside account id}"
ENVF=/etc/porchside-integrations.env
curl -fsSL "https://raw.githubusercontent.com/reagentnate-png/porchside/$REF/server/integrations/install.sh" -o /root/integrations.sh
bash /root/integrations.sh "$REF"
echo
SECRET=""
for try in 1 2 3; do
  printf "Paste the PostGrid webhook secret, then press Enter (it won't show): "; IFS= read -rs SECRET || true; echo
  SECRET="$(printf '%s' "$SECRET" | sed $'s/\x1b\\[20[01]~//g' | tr -d "[:space:][:cntrl:]\"'")"
  case "$SECRET" in
    "") echo "Nothing was pasted.";;
    postgres*) echo "That's the Neon string. This one is the secret from your webhook in PostGrid.";;
    http*) echo "That's the webhook's address. Copy its secret instead.";;
    *[!A-Za-z0-9_.+/=-]*) echo "That has characters a webhook secret wouldn't have. It may be hidden; show it in PostGrid, then copy.";;
    *) [ "${#SECRET}" -ge 20 ] && break; echo "That's too short to be the webhook secret.";;
  esac
  SECRET=""; [ "$try" = 3 ] && { echo "That was the third try. Everything before this step is saved. Run the same command again."; exit 1; }
  echo "Let's try that again."
done
umask 077
TMP="$(mktemp)"; grep -v '^POSTGRID_WEBHOOK_SECRET=\|^PORCHSIDE_OWNER_ID=' "$ENVF" > "$TMP" || true
printf 'POSTGRID_WEBHOOK_SECRET=%s\nPORCHSIDE_OWNER_ID=%s\n' "$SECRET" "$OWNER" >> "$TMP"
cat "$TMP" > "$ENVF"; rm -f "$TMP"
systemctl restart porchside-integrations; sleep 3
URL=https://api.porchsidecrm.com/integrations/hooks/postgrid
BODY='{"type":"letter.updated","data":{"id":"letter_check","live":false,"status":"ready"}}'; T=$(date +%s)
SIG=$(printf '%s.%s' "$T" "$BODY" | SECRET="$SECRET" node -e 'let b="";process.stdin.on("data",c=>b+=c).on("end",()=>process.stdout.write(require("crypto").createHmac("sha256",process.env.SECRET).update(b).digest("hex")))')
unset SECRET
echo "---- RESULTS ----"
echo "signed check (want 200): $(curl -s -o /dev/null -w '%{http_code}' -X POST -H "PostGrid-Signature: t=$T,v1=$SIG" -H 'Content-Type: application/json' -d "$BODY" "$URL")"
echo "unsigned check (want 401): $(curl -s -o /dev/null -w '%{http_code}' -X POST -H 'Content-Type: application/json' -d "$BODY" "$URL")"
