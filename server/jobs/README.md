# Porchside jobs
Four daily or weekly chores as plain rules on the server (no model): the expired-list reminder, the
activity half of the tracker autofill, missing-info suggestions and the receipt log.

- `schema.sql` first (database owner), then `bash install.sh <commit> <account id>` as root.
- Starts in shadow mode. Set `LIVE=1` in `/etc/porchside-jobs.env` once the output has been checked.
- Closings, deal-desk contracts and 2027 HQ numbers are not read here: the server can't reach them.
- `node test.mjs` runs the rules against made-up data.
