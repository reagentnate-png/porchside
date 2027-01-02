# Porchside jobs
Four daily or weekly chores as plain rules on the server (no model): the expired-list reminder, the
activity half of the tracker autofill, missing-info suggestions and the receipt log.

- `schema.sql` first (database owner), then `bash install.sh <commit> <account id>` as root.
- Starts in shadow mode. Set `LIVE=1` in `/etc/porchside-jobs.env` once the output has been checked.
- Closings, deal-desk contracts and 2027 HQ numbers are not read here: the server can't reach them.
- `node test.mjs` runs the rules against made-up data.

## Bookkeeping (receipts job)
Tabs in the receipts sheet: `Receipts` (booked), `To review` (new vendors: pick a business or Personal; the answer is remembered), `Vendor rules` (what was answered), `Income` (brokerage commission statements), `Statement` (paste date, description, amount from a bank or card export; no account numbers), `Summary`.
Private spending is never written; which senders count is `PRIVATE_WORDS` in the server's settings file, not this repo. To read further back: run the job with `SINCE=2026/01/01`.
Mileage: the receipts job also reads emailed Gridwise reports (PDF) into the `Mileage` tab and puts Gridwise expenses on `To review`. Reports are believed only from Gridwise or from the addresses in `GRIDWISE_FROM` on the server.
