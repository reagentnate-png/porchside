/* Porchside mailer: the bridge between Porchside, Lofty and PostGrid. Runs on the Porchside server every hour.

   1. SOI postcards: a week before each month's card, reads the people tagged SOI in Lofty who have a
      mailing address and queues one postcard each as "ready". Lofty is only read, never changed.
   Nothing here approves mail. Every batch, of every kind, waits as "ready" until Nate has read each
   letter and said yes to that batch and its total; a letter changed after his yes goes back to "ready".
   2. Sends what Nate approved: only rows marked approved, only while the batch stays within the piece
      count and total he said yes to (public.mail_batches, which this service can't write).
   3. Checks mailed pieces for returns.
   The queue: what goes next is decided by queuePlan below, the same rules Porchside shows on its Mail queue page.
   Nothing goes unless the owner turned automatic sending on (mail_settings.auto_on, which this service can't write).
   Each piece needs room in the month's budget and in the wallet. When either runs out, everything after it waits.
   A letter past its good_until never goes: an expired listing waits for a new MLS check, a birthday card is too late.

   Commands: run (live key) | proof [n] (test key: makes up to n sample proofs, mails nothing)
   Env: DATABASE_URL, POSTGRID_KEY, LOFTY_API_KEY (optional), RETURN_NAME, RETURN_LINE1, RETURN_CITY, RETURN_STATE, RETURN_ZIP */
import { readFileSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import { fileURLToPath } from 'node:url';

const PG = 'https://api.postgrid.com/print-mail/v1', LOFTY = 'https://api.lofty.com/v1.0';
const SAFE_RETRY_MS = 20 * 3600e3; /* PostGrid remembers a repeat key for 24 hours */
const esc = s => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const day = d => d.toISOString().slice(0, 10);
/* The same address rule as Porchside's mail page: house number plus the first real word of the street */
const norm = s => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9 ]+/g, ' ').replace(/\s+/g, ' ').trim();
export function addrKey(s) {
  const w = norm(s).split(' '); if (!/^\d+[a-z]?$/.test(w[0] || '')) { const box = norm(s).match(/^p ?o box (\d+)/); return box ? 'box ' + box[1] : ''; }
  const rest = w.slice(1).filter(x => !/^(n|s|e|w|ne|nw|se|sw|north|south|east|west)$/.test(x)); return rest[0] ? w[0] + ' ' + rest[0] : '';
}
export const detroitDay = now => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Detroit' }).format(now);

/* mail-queue rules: start */
const QUEUE_DATED = { birthday: 1, anniversary: 1 };
function queuePlan(pieces, m) {
  /* pieces: {id, group, prio, good, send, at, price}; m: {today, soon, wallet, month, spent: {group: $}} */
  const out = [], open = [];
  for (const p of pieces) {
    const why = p.good && p.good < m.today ? (QUEUE_DATED[p.group] ? 'late' : 'recheck') : p.send && p.send > m.soon ? 'early' : '';
    if (why) out.push({ ...p, state: why }); else open.push(p);
  }
  const by = (a, b) => a.prio - b.prio || String(a.at).localeCompare(String(b.at)) || String(a.id).localeCompare(String(b.id));
  const first = open.filter(p => p.prio === 0).sort(by), dated = open.filter(p => p.prio !== 0 && QUEUE_DATED[p.group]).sort((a, b) => String(a.good || '9').localeCompare(String(b.good || '9')) || by(a, b));
  const line = [...first, ...dated], spent = { ...m.spent }, kinds = {};
  for (const p of line) spent[p.group] = (spent[p.group] || 0) + p.price;
  for (const p of open.filter(p => p.prio !== 0 && !QUEUE_DATED[p.group]).sort(by)) (kinds[p.group] = kinds[p.group] || []).push(p);
  /* The kind that has had the least money this month goes next, so no one kind uses it all. */
  for (let g; (g = Object.keys(kinds).filter(k => kinds[k].length).sort((a, b) => (spent[a] || 0) - (spent[b] || 0) || a.localeCompare(b))[0]);) { const p = kinds[g].shift(); spent[g] = (spent[g] || 0) + p.price; line.push(p); }
  let wallet = m.wallet, month = m.month, stop = '';
  const going = line.map(p => { if (!stop) { if (p.price > month + 1e-6) stop = 'month'; else if (p.price > wallet + 1e-6) stop = 'wallet'; } if (!stop) { wallet -= p.price; month -= p.price; } return { ...p, state: stop || 'go' }; });
  return [...going, ...out];
}
/* mail-queue rules: end */
export { queuePlan };

export function createMailer({ db, fetch, env, settings, letterHtml, readCard, now = () => new Date(), log = console, pieces }) {
  const live = /^live_/.test(env.POSTGRID_KEY || ''), test = /^test_/.test(env.POSTGRID_KEY || '');
  const from = { firstName: env.RETURN_NAME, addressLine1: env.RETURN_LINE1, city: env.RETURN_CITY, provinceOrState: env.RETURN_STATE, postalOrZip: env.RETURN_ZIP, countryCode: 'US' };
  async function call(url, headers, body) {
    const r = await fetch(url, { method: body ? 'POST' : 'GET', headers: { Accept: 'application/json', ...(body ? { 'Content-Type': 'application/json' } : {}), ...headers }, body: body && JSON.stringify(body), signal: AbortSignal.timeout(30000) });
    const t = await r.text(); let j = null; try { j = JSON.parse(t); } catch {}
    if (!r.ok || !j) throw Object.assign(new Error((j && j.error && j.error.message) || 'HTTP ' + r.status), { status: r.status });
    return j;
  }
  const pg = (path, body, key) => call(PG + path, { 'x-api-key': env.POSTGRID_KEY, ...(key ? { 'Idempotency-Key': key } : {}) }, body);
  const path = kind => kind === 'postcard' ? '/postcards' : '/letters';

  function order(p) {
    const r = p.recipient || {};
    for (const k of ['name', 'line1', 'city', 'state', 'zip']) if (!r[k]) throw Object.assign(new Error('Missing ' + k), { status: 400 });
    const base = { to: { firstName: r.name, addressLine1: r.line1, ...(r.line2 ? { addressLine2: r.line2 } : {}), city: r.city, provinceOrState: r.state, postalOrZip: r.zip, countryCode: 'US' }, from, mailingClass: 'first_class',
      description: `${p.batch}: ${r.name}`.slice(0, 120), metadata: { piece: p.piece_id },
      mergeVariables: Object.fromEntries(Object.entries(p.vars || {}).map(([k, v]) => [k, esc(v).replace(/\(\d{3}\) \d{3}-\d{4}/g, '<span style="white-space:nowrap">$&</span>')])) }; /* a phone number never splits over two lines */
    if (p.send_on && day(p.send_on) > detroitDay(now())) base.sendDate = day(p.send_on);
    if (p.kind === 'postcard') { const c = readCard(p.vars.card); return { ...base, size: '6x4', frontHTML: c.front, backHTML: c.back }; }
    return { ...base, size: 'us_letter', color: true, doubleSided: false, addressPlacement: 'top_first_page',
      /* Only owners whose listing ended get the goals page on the letterhead. */
      html: p.mail_group === 'expired' ? letterHtml : letterHtml.replace('start.reagentnathaniel.com/goals', 'reagentnathaniel.com') };
  }

  async function money() {
    const s = (await db.query('select auto_on, month_cap::float8 cap, price_letter::float8 letter, price_postcard::float8 postcard from mail_settings where owner_id=$1', [settings.ownerId])).rows[0];
    if (!s) return null;
    const month = detroitDay(now()).slice(0, 7) + '-01';
    const f = (await db.query(`select coalesce(sum(amount),0)::float8 funds, coalesce(-sum(amount) filter (where amount<0 and (created_at at time zone 'America/Detroit')::date >= $2::date),0)::float8 outside from mail_funds where owner_id=$1`, [settings.ownerId, month])).rows[0];
    /* A piece that was cut off mid-send may already be ordered, so it counts as spent. */
    const rows = (await db.query(`select g, sum(c)::float8 all_time, coalesce(sum(c) filter (where due or mailed_on >= $2::date),0)::float8 this_month from (
        select mail_group g, bool_or(status='sending') due, max(mailed_on) mailed_on, case when bool_or(status='sending') then (case when min(kind)='postcard' then $3::numeric else $4::numeric end) else sum(coalesce(cost,0)) end c
        from mail_letters where owner_id=$1 and (status='sending' or (status in ('mailed','returned') and provider='PostGrid')) group by coalesce(piece_id, id), mail_group) q group by g`, [settings.ownerId, month, s.postcard, s.letter])).rows;
    const spent = Object.fromEntries(rows.map(r => [r.g, r.this_month]));
    return { on: s.auto_on, price: { letter: s.letter, postcard: s.postcard }, wallet: f.funds - rows.reduce((t, r) => t + r.all_time, 0), month: s.cap - f.outside - rows.reduce((t, r) => t + r.this_month, 0), spent };
  }

  async function sendApproved() {
    const out = { sent: 0, held: 0, failed: 0, waiting: 0, blocked: [] };
    const first = await money();
    if (!first || !first.on) return { ...out, off: true };
    if (!live) throw new Error('Sending needs the live PostGrid key');
    for (const k of ['RETURN_NAME', 'RETURN_LINE1', 'RETURN_CITY', 'RETURN_STATE', 'RETURN_ZIP']) if (!env[k]) throw new Error('The return address is missing ' + k);
    const today = detroitDay(now()), soon = day(new Date(Date.parse(today + 'T12:00:00Z') + 7 * 864e5)), pool = new Map(), tried = new Set();
    for (const { batch } of (await db.query(`select distinct batch from mail_letters where owner_id=$1 and status in ('approved','sending')`, [settings.ownerId])).rows) {
      const ok = (await db.query('select approved_pieces n, approved_total t from mail_batches where owner_id=$1 and batch=$2', [settings.ownerId, batch])).rows[0];
      const pieces = (await db.query(`select piece_id, min(kind) kind, min(mail_group) mail_group, min(batch) batch, (array_agg(recipient))[1] recipient, (array_agg(vars))[1] vars, min(send_on) send_on, min(good_until) good_until, min(prio) prio, min(created_at) created_at,
          min(sending_at) sending_at, bool_or(status='sending') started, bool_or(status in ('approved','sending')) due, bool_or(status in ('mailed','returned')) done
        from mail_letters where owner_id=$1 and batch=$2 and status in ('approved','sending','mailed','returned') group by piece_id`, [settings.ownerId, batch])).rows;
      const total = pieces.reduce((s, p) => s + first.price[p.kind], 0);
      if (!ok || pieces.some(p => !p.piece_id) || pieces.length > ok.n || total > Number(ok.t) + 0.005) { out.blocked.push(batch); log.error(`${batch}: not covered by an approval, nothing sent`); continue; }
      for (const p of pieces) if (p.due && !p.done) pool.set(p.piece_id, p);
    }
    const hold = (p, why) => db.query(`update mail_letters set status='held', held_why=$3, updated_at=now() where owner_id=$1 and piece_id=$2`, [settings.ownerId, p.piece_id, why]);
    const shape = p => ({ id: p.piece_id, group: p.mail_group, prio: p.prio, good: p.good_until ? day(p.good_until) : '', send: p.send_on ? day(p.send_on) : '', at: p.created_at.toISOString(), price: first.price[p.kind] });
    async function one(p) {
      try {
        let res = null;
        if (p.started && now() - p.sending_at > SAFE_RETRY_MS) {
          /* Too old to repeat safely: find out whether PostGrid already has it, and never guess. */
          const s = await pg(`${path(p.kind)}?limit=10&search=${encodeURIComponent(JSON.stringify({ 'metadata.piece': p.piece_id }))}`);
          res = (s.data || []).find(o => o.metadata && o.metadata.piece === p.piece_id) || null;
          if (!res) { await hold(p, 'An earlier send was cut off. Check PostGrid before sending again.'); out.held++; return true; }
        }
        if (!res) {
          const body = order(p);
          /* Every address passes PostGrid's own check right before its letter is ordered, whoever put it in the queue. */
          if (!p.started && await cameBack(p.recipient)) { await hold(p, 'Mail to this address came back. Get the right address first.'); out.held++; return true; }
          if (!p.started) { const c = await pg('/contacts', body.to); if (!['verified', 'corrected'].includes(c.addressStatus)) { await hold(p, "The mailing address didn't pass PostGrid's check"); out.held++; return true; } }
          /* Taken back, changed or switched off a moment ago: leave it. */
          if (!p.started && !(await db.query(`update mail_letters set status='sending', sending_at=$3, updated_at=now() where owner_id=$1 and piece_id=$2 and status='approved' and exists (select 1 from mail_settings where owner_id=$1 and auto_on)`, [settings.ownerId, p.piece_id, now()])).rowCount) return true;
          res = await pg(path(p.kind), body, p.piece_id);
        }
        /* One piece can cover several homes: put its cost on one row so totals add up. */
        await db.query(`update mail_letters m set status='mailed', provider='PostGrid', provider_ref=$3, mailed_on=$4, updated_at=now(),
            cost=case when m.id=(select min(id::text)::uuid from mail_letters where owner_id=$1 and piece_id=$2) then $5::numeric else 0 end
          where owner_id=$1 and piece_id=$2 and status in ('approved','sending')`, [settings.ownerId, p.piece_id, res.id, res.sendDate ? detroitDay(new Date(res.sendDate)) : today, first.price[p.kind]]);
        out.sent++;
      } catch (e) {
        if ([400, 422].includes(e.status)) { await hold(p, 'PostGrid refused it: ' + String(e.message).slice(0, 160)); out.held++; }
        else { out.failed++; log.error(`${p.batch} ${p.piece_id}: ${e.message}`); if ([401, 402, 403, 429].includes(e.status)) return false; }
      }
      return true;
    }
    for (const p of [...pool.values()].filter(p => p.started)) { tried.add(p.piece_id); if (!await one(p)) return out; }
    /* Planned again before every piece, so the budget, the wallet and the off switch always hold. */
    for (;;) {
      const m = await money(); if (!m.on) break;
      const plan = queuePlan([...pool.values()].filter(p => !tried.has(p.piece_id)).map(shape), { today, soon, wallet: m.wallet, month: m.month, spent: m.spent });
      const next = plan.find(p => p.state === 'go'); if (!next) { out.waiting = plan.length; break; }
      tried.add(next.id); if (!await one(pool.get(next.id))) break;
    }
    return out;
  }

  /* Reads every order of the last 90 days from PostGrid, so an update its webhook missed still lands, returns included. */
  async function checkReturns() {
    const since = new Date(now() - 90 * 864e5).toISOString(); let seen = 0, back = 0;
    for (const kind of ['letter', 'postcard']) for (let skip = 0; skip < 5000; skip += 100) {
      const list = (await pg(`${path(kind)}?limit=100&skip=${skip}`)).data || [];
      for (const o of list) {
        const p = pieces.pieceOf({ type: kind + '.updated', data: o }); if (!p || String(o.createdAt || '') < since) continue; seen++;
        await pieces.mailDb(db).save(settings.ownerId, p);
        if (o.createdAt) await db.query('update mail_pieces set created_at=$3 where owner_id=$1 and order_id=$2 and created_at>$3', [settings.ownerId, p.order, o.createdAt]);
      }
      if (list.length < 100 || String(list[list.length - 1].createdAt || '') < since) break;
    }
    back = (await db.query(`update mail_letters l set status=case when p.status='cancelled' then 'cancelled' else 'returned' end, updated_at=now() from mail_pieces p
      where l.owner_id=$1 and p.owner_id=$1 and p.order_id=l.provider_ref and l.status='mailed' and (p.status='cancelled' or p.imb_status='returned_to_sender')`, [settings.ownerId])).rowCount;
    return { seen, changed: back };
  }
  /* Mail to this person at this address already came back: don't pay to do it again. */
  async function cameBack(r) {
    const who = s => [...new Set(norm(s).split(' ').filter(w => w.length > 1 && w !== 'and'))].sort().join(' ');
    return (await db.query(`select to_name, to_address, imb_on from mail_pieces where owner_id=$1 and imb_status='returned_to_sender' and not address_ok`, [settings.ownerId])).rows
      .find(p => addrKey(p.to_address) && addrKey(p.to_address) === addrKey(r.line1) && String(p.to_address).includes(String(r.zip).slice(0, 5)) && who(p.to_name) === who(r.name));
  }

  /* The plans start on the 1st with the card two days in, so the card is due on the 3rd. */
  async function prepareCards() {
    const S = settings.soi, t = new Date(detroitDay(now()) + 'T12:00:00Z');
    for (const off of [0, 1]) {
      const due = new Date(Date.UTC(t.getUTCFullYear(), t.getUTCMonth() + off, S.dayOfMonth, 12)), card = S.cards[due.getUTCMonth() + 1];
      const left = Math.round((due - t) / 864e5);
      if (left < 0 || left > S.prepareDaysBefore || !card) continue;
      if (!env.LOFTY_API_KEY) return { skipped: 'No Lofty key' };
      const name = due.toLocaleString('en-US', { month: 'long', timeZone: 'UTC' }), batch = `SOI ${name} ${due.getUTCFullYear()} postcard`;
      const people = []; let noAddress = 0; const seen = new Set();
      for (let offset = 0; offset < 5000; offset += 100) {
        const j = await call(`${LOFTY}/leads?anyTags=${encodeURIComponent(S.tag)}&limit=100&offset=${offset}`, { Authorization: 'token ' + env.LOFTY_API_KEY });
        const leads = j.leads || j.data || []; let fresh = 0;
        for (const l of leads) {
          if (seen.has(l.leadId)) continue; seen.add(l.leadId); fresh++;
          if (!(l.tags || []).some(x => String(x.tagName || x).toLowerCase() === S.tag.toLowerCase())) continue;
          const a = (l.leadPropertyList || []).find(x => x.mailAddress && x.streetAddress && x.city && x.state && x.zipCode);
          const who = [l.firstName, l.lastName].filter(Boolean).join(' ').trim();
          if (!a || !who) { noAddress++; continue; }
          people.push({ id: String(l.leadId), first: l.firstName || '', rec: { name: who, line1: a.streetAddress, city: a.city, state: a.state, zip: a.zipCode } });
        }
        if (leads.length < 100 || !fresh) break;
      }
      /* A quarter of the month's budget buys a set number of cards. People who have waited longest since their last one go first. */
      const cap = (await db.query('select month_cap::float8 c, price_postcard::float8 p from mail_settings where owner_id=$1', [settings.ownerId])).rows[0];
      if (!cap) return { skipped: 'No mail settings' };
      const room = Math.floor((cap.c / 4 + 0.0001) / cap.p);
      const rows = (await db.query(`select lead_id, max(send_on) last, bool_or(letter=$2) now from mail_letters where owner_id=$1 and mail_group='soi' and lead_id is not null and status<>'cancelled' group by lead_id`, [settings.ownerId, batch])).rows;
      const last = new Map(rows.map(r => [r.lead_id, r])), queued = rows.filter(r => r.now).length;
      const turn = people.filter(p => !(last.get(p.id) || {}).now).sort((a, b) => (+((last.get(a.id) || {}).last || 0)) - (+((last.get(b.id) || {}).last || 0)) || a.id.localeCompare(b.id, 'en', { numeric: true })).slice(0, Math.max(0, room - queued));
      let added = 0;
      for (const p of turn) added += (await db.query(`insert into mail_letters (owner_id, kind, mail_group, property, owner_name, mail_to, letter, batch, status, piece_id, recipient, vars, lead_id, send_on)
          values ($1,'postcard','soi','',$2,$3,$4,$4,'ready',$5,$6,$7,$8,$9) on conflict do nothing`,
          [settings.ownerId, p.rec.name, `${p.rec.line1}, ${p.rec.city}, ${p.rec.state} ${p.rec.zip}`, batch, randomUUID(), p.rec, { card, firstName: p.first }, p.id, day(due)])).rowCount;
      return { batch, added, noAddress, nextMonths: Math.max(0, people.length - queued - added) };
    }
    return { skipped: 'No card due' };
  }

  /* Test key only. Shows how PostGrid will print it; PostGrid mails nothing made with a test key. */
  async function proof(n = 1) {
    if (!test) throw new Error('Proofs use the test PostGrid key');
    const rows = (await db.query(`select distinct on (piece_id) * from mail_letters where owner_id=$1 and status in ('ready','approved') and piece_id is not null limit $2`, [settings.ownerId, n])).rows;
    const out = []; for (const p of rows) { const o = await pg(path(p.kind), order(p), randomUUID()); out.push({ id: o.id, url: o.url || null }); }
    return out;
  }
  async function run() {
    const out = {};
    for (const [k, f] of [['cards', prepareCards], ['returns', checkReturns], ['mail', sendApproved]])
      try { out[k] = await f(); } catch (e) { out[k] = { error: e.message }; log.error(`${k}: ${e.message}`); }
    return out;
  }
  return { run, sendApproved, checkReturns, prepareCards, proof, order };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const here = p => new URL(p, import.meta.url), { default: pgm } = await import('pg');
  const db = new pgm.Client({ connectionString: process.env.DATABASE_URL }); await db.connect();
  /* One run at a time, so an hourly run can't overlap a manual one. */
  const { rows: [{ got }] } = await db.query(`select pg_try_advisory_lock(hashtext('porchside-mailer')) got`);
  if (!got) { console.log('Already running.'); await db.end(); process.exit(0); }
  const pieces = await import('./postgrid.mjs').catch(() => import('../integrations/postgrid.mjs'));
  const m = createMailer({ db, pieces, fetch, env: process.env, settings: JSON.parse(readFileSync(here('settings.json'))), letterHtml: readFileSync(here('letter.html'), 'utf8'),
    readCard: c => { if (!/^[a-z0-9-]+$/.test(c)) throw new Error('Bad card name'); return { front: readFileSync(here(`cards/${c}-front.html`), 'utf8'), back: readFileSync(here(`cards/${c}-back.html`), 'utf8') }; } });
  const cmd = process.argv[2] || 'run';
  try { console.log(JSON.stringify(cmd === 'proof' ? await m.proof(Number(process.argv[3]) || 1) : await m.run(), null, 1)); } finally { await db.end(); }
}
