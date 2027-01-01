/* Automatic contact lookups with Tracerfy, for people who connected their own key and turned lookups on.

   Each run, per person: finish what is waiting, then look up 1st and 2nd tier people who have an address
   and no number (a "normal" trace: name plus address, 1 credit a find, misses free), then check every
   number found against the Do Not Call lists (1 credit a number). Numbers land in contact_suggestions for
   a tap in Porchside, and check results in dnc_results, the same table the other Do Not Call checks use.

   Money: a lookup_log row goes in at full price before each request, and the database refuses the row when
   lookups are off or the month's limit would be passed. A request that may or may not have gone through is
   kept at full price and never repeated. Nothing is sent without enough Tracerfy credits to cover it, so an
   account with a saved card can't run up a bill here. */
import { createHash } from 'node:crypto';

const HOST = 'https://tracerfy.com', CREDIT = 0.02, BATCH = 25, POLL_MS = 31000, POLLS = 12;
const AGAIN_DAYS = 180, GIVE_UP_MS = 24 * 3600e3;
const digits = p => String(p || '').replace(/\D/g, '').slice(-10);
const words = s => String(s || '').toLowerCase().normalize('NFD').replace(/[^a-z ]/g, '').trim();
const yes = v => /^(true|yes|y|1)$/i.test(String(v ?? '').trim()), no = v => /^(false|no|n|0)$/i.test(String(v ?? '').trim());
export const detroitDay = d => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Detroit' }).format(d);

const SUF = 'st|street|ave|avenue|rd|road|dr|drive|ln|lane|ct|court|cir|circle|blvd|boulevard|pl|place|way|ter|terrace|trl|trail|pkwy|parkway|hwy|highway';
export function splitAddress(a) {
  const s = String(a || '').replace(/\s+/g, ' ').replace(/,?\s*(USA|United States)$/i, '').trim();
  const m = s.match(/^(.*?),?\s+(MI|Michigan|[A-Z]{2})\.?,?\s*(\d{5})?(?:-\d{4})?$/i); if (!m || !/^\d/.test(m[1])) return null;
  const head = m[1].replace(/,$/, ''), i = head.lastIndexOf(',');
  let street, city;
  if (i > 0) { street = head.slice(0, i).trim(); city = head.slice(i + 1).trim(); }
  else { const q = head.match(new RegExp(`^(\\d+.*?\\s(?:${SUF})\\.?)\\s+(?!(?:${SUF})\\b)([A-Za-z. ]+)$`, 'i')); if (!q) return null; street = q[1]; city = q[2].trim(); }
  if (!/^\d+\S*\s+\S/.test(street) || !/^[A-Za-z][A-Za-z. '-]+$/.test(city)) return null;
  return { address: street, city, state: /^michigan$/i.test(m[2]) ? 'MI' : m[2].toUpperCase(), zip: m[3] || '' };
}
const ref = (c, a) => createHash('sha256').update([words(c.first), words(c.last), a.address.toLowerCase(), a.city.toLowerCase(), a.zip].join('|')).digest('hex').slice(0, 32);
export function bestPhone(r) {
  const ok = p => /^[2-9]\d{2}[2-9]\d{6}$/.test(digits(p));
  return digits([/mobile|wireless|cell/i.test(r.primary_phone_type || '') ? r.primary_phone : '', r.mobile_1, r.primary_phone, r.mobile_2, r.landline_1].find(p => p && ok(p)) || '');
}
export function samePerson(c, r) {
  const a = words(c.first).split(' ')[0], b = words(r.first_name).split(' ')[0];
  return words(c.last) === words(r.last_name) && !!a && !!b && (a === b || (Math.min(a.length, b.length) >= 3 && (a.startsWith(b) || b.startsWith(a))));
}
/* Full results file: a number is clear only when is_clean is true and no flag is set. Unreadable rows are left out. */
export function readScrub(text, asked) {
  const rows = String(text).replace(/^\uFEFF/, '').split(/\r?\n/).filter(Boolean).map(l => (l.match(/("([^"]|"")*"|[^,]*)(,|$)/g) || []).map(x => x.replace(/,$/, '').replace(/^"|"$/g, '').replace(/""/g, '"').trim()));
  const head = (rows.shift() || []).map(h => h.toLowerCase().replace(/[^a-z0-9]+/g, '_')), at = n => head.indexOf(n), out = new Map();
  if (at('phone') < 0 || at('is_clean') < 0) throw new Error('Tracerfy changed its Do Not Call file');
  for (const r of rows) {
    const p = digits(r[at('phone')]), c = r[at('is_clean')]; if (!asked.has(p) || !(yes(c) || no(c))) continue;
    out.set(p, !!out.get(p) || !yes(c) || ['national_dnc', 'state_dnc', 'litigator'].some(k => at(k) >= 0 && yes(r[at(k)])));
  }
  return out;
}

export function createLookup({ db, open, fetch = globalThis.fetch, now = () => new Date(), sleep = ms => new Promise(r => setTimeout(r, ms)), log = console }) {
  const call = async (key, path, { json, form } = {}) => {
    const r = await fetch(HOST + path, { method: json || form ? 'POST' : 'GET', redirect: 'error', headers: { Authorization: 'Bearer ' + key, Accept: 'application/json', 'User-Agent': 'Porchside/1.0', ...(json ? { 'Content-Type': 'application/json' } : {}) }, body: json ? JSON.stringify(json) : form, signal: AbortSignal.timeout(45000) });
    const t = await r.text(); let b = null; try { b = JSON.parse(t); } catch {}
    if (!r.ok) throw Object.assign(new Error('Tracerfy answered ' + r.status), { status: r.status });
    if (b === null) throw new Error('Tracerfy sent something unreadable');
    return b;
  };
  const credits = async key => { const b = (await call(key, '/v1/api/analytics/')).balance; if (typeof b !== 'number') throw new Error("Tracerfy didn't show a credit balance"); return b; };
  /* Refused outright means nothing was charged. Anything else might have gone through, so it stays at full price. */
  const refused = e => [400, 401, 402, 403, 404, 405, 422, 429].includes(e.status);
  const plain = e => e.status === 401 ? "Tracerfy didn't accept the key. Connect it again." : e.status === 402 ? 'Out of Tracerfy credits. Add some and lookups carry on.' : e.status === 403 ? 'Tracerfy has paused this account.' : String(e.message || e).slice(0, 180);

  /* Reserve rows one by one; stop at the limit. Returns what was reserved. */
  async function reserve(uid, rows) {
    const got = []; let full = false;
    for (const r of rows) { try { got.push({ ...r, id: await db.add(uid, r.kind, r.contact_id || '', r.ref, CREDIT) }); } catch (e) { if (/monthly limit|are off/.test(e.message)) { full = true; break; } throw e; } }
    return { got, full };
  }
  async function send(uid, rows, go) {
    try { const q = await go(); if (!q) throw new Error("Tracerfy didn't give a job number"); await db.set(rows.map(r => r.id), { status: 'waiting', queue: String(q) }); return true; }
    catch (e) { await db.set(rows.map(r => r.id), refused(e) ? { status: 'failed', cost: 0, detail: plain(e) } : { status: 'held', detail: 'No clear answer, so not sent again' }); throw e; }
  }

  async function finishTrace(uid, key, queue, rows, job) {
    const found = await call(key, '/v1/api/queue/' + encodeURIComponent(queue)), by = new Map();
    for (const r of Array.isArray(found) ? found : []) if (r.label && !by.has(String(r.label))) by.set(String(r.label), r);
    const due = new Map((await db.people(uid)).map(c => [c.contact_id, c]));
    let paid = Math.round(Number(job.credits_deducted ?? by.size)) || 0;
    for (const row of rows) {
      const r = by.get(row.id), c = due.get(row.contact_id), phone = r ? bestPhone(r) : '', cost = r && paid > 0 ? (paid--, CREDIT) : 0;
      /* If the card changed while this ran (a number was typed in), nothing is suggested. */
      const use = phone && c && samePerson(c, r);
      if (use) await db.suggest(uid, row.contact_id, phone, 'Tracerfy, same name and address');
      await db.set([row.id], { status: use ? 'found' : 'none', cost, detail: !r ? 'No match' : use ? '' : !phone ? 'Match had no number' : c ? 'Different name at that address' : 'Card changed meanwhile' });
    }
    if (paid > 0 && rows[0]) await db.addCost(rows[0].id, paid * CREDIT);
  }
  async function finishScrub(uid, queue, rows, job) {
    const u = new URL(job.download_url); if (u.protocol !== 'https:' || !/(^|\.)(tracerfy\.com|digitaloceanspaces\.com)$/.test(u.hostname)) throw new Error('Unexpected file address from Tracerfy');
    const f = await fetch(u.href, { redirect: 'error', signal: AbortSignal.timeout(45000) }); if (!f.ok) throw new Error("Couldn't read the Do Not Call file");
    const res = readScrub(await f.text(), new Set(rows.map(r => r.ref)));
    for (const row of rows) {
      if (res.has(row.ref)) await db.dnc(uid, row.ref, res.get(row.ref), detroitDay(now()));
      await db.set([row.id], { status: res.has(row.ref) ? 'found' : 'none', cost: CREDIT, detail: res.has(row.ref) ? '' : 'No result for this number' });
    }
  }
  /* Waiting jobs: true when none are left. */
  async function settle(uid, key) {
    const open_ = await db.openRows(uid); if (!open_.length) return true;
    const late = r => now() - new Date(r.created_at) > GIVE_UP_MS;
    const stuck = open_.filter(r => r.status === 'sending' || late(r));
    if (stuck.length) await db.set(stuck.map(r => r.id), { status: 'held', detail: 'Never finished, so not sent again' });
    const groups = new Map(); for (const r of open_) if (!stuck.includes(r)) { const k = r.kind + ':' + r.queue_id; groups.set(k, [...(groups.get(k) || []), r]); }
    if (!groups.size) return true;
    const jobs = [...groups.values()].some(g => g[0].kind === 'trace') ? await call(key, '/v1/api/queues/') : [];
    let left = 0;
    for (const g of groups.values()) {
      const q = g[0].queue_id, job = g[0].kind === 'trace' ? (jobs || []).find(j => String(j.id) === q) : await call(key, '/v2/api/dnc/queue/' + encodeURIComponent(q));
      if (!job || job.pending !== false) { left++; continue; }
      await (g[0].kind === 'trace' ? finishTrace(uid, key, q, g, job) : finishScrub(uid, q, g, job));
    }
    return !left;
  }
  const wait = async (uid, key) => { for (let i = 0; i < POLLS; i++) { await sleep(POLL_MS); if (await settle(uid, key)) return true; } return false; };

  async function runOne(row) {
    const uid = row.user_id, key = open(row.secret_enc).token;
    if (!await settle(uid, key) && !await wait(uid, key)) return 'waiting';
    const s = await db.settings(uid); if (!s || !s.is_on) return 'off';
    let note = '';
    /* 1. Numbers found earlier that never got their Do Not Call check, 2. new people, 3. their checks. */
    const scrub = async () => {
      const ps = (await db.unchecked(uid)).slice(0, 100); if (!ps.length) return;
      if (await credits(key) < ps.length) { note = 'Out of Tracerfy credits, so new numbers still wait on their Do Not Call check.'; return; }
      const { got, full } = await reserve(uid, ps.map(p => ({ kind: 'dnc', ref: p }))); if (full) note = 'limit'; if (!got.length) return;
      await send(uid, got, async () => (await call(key, '/v2/api/dnc/scrub/', { json: { phones: got.map(g => g.ref) } })).dnc_queue_id);
      await wait(uid, key);
    };
    await scrub();
    const done = await db.recent(uid, AGAIN_DAYS), todo = [];
    for (const c of await db.people(uid)) { const a = splitAddress(c.address); if (!a) continue; const r = ref(c, a); if (!done.has(c.contact_id + ':' + r)) todo.push({ kind: 'trace', contact_id: c.contact_id, ref: r, c, a }); }
    if (todo.length) {
      /* Each person can cost a find plus a check, so keep room for both. */
      const room = Math.floor((Number(s.monthly_cap) - await db.spent(uid) + 1e-6) / (2 * CREDIT)), have = Math.floor(await credits(key) / 2);
      const pick = todo.slice(0, Math.max(0, Math.min(BATCH, room, have)));
      if (!pick.length) note = room < 1 ? 'limit' : 'Out of Tracerfy credits. Add some and lookups carry on.';
      else {
        const { got } = await reserve(uid, pick);
        if (got.length) {
          const form = new FormData();
          form.set('json_data', JSON.stringify(got.map(g => ({ ref: g.id, first: g.c.first, last: g.c.last, ...g.a }))));
          for (const [k, v] of Object.entries({ address_column: 'address', city_column: 'city', state_column: 'state', zip_column: 'zip', first_name_column: 'first', last_name_column: 'last', mail_address_column: 'address', mail_city_column: 'city', mail_state_column: 'state', mailing_zip_column: 'zip', trace_type: 'normal', label_column: 'ref' })) form.set(k, v);
          await send(uid, got, async () => (await call(key, '/v1/api/trace/', { form })).queue_id);
          if (await wait(uid, key)) await scrub();
        }
      }
    }
    if (note === 'limit') note = `This month's $${Number(s.monthly_cap)} limit is used up. Lookups start again on the 1st.`;
    await db.mark(uid, note || null);
    return note || 'ok';
  }

  const busy = new Set();
  async function run(only) {
    for (const row of await db.connected()) {
      if ((only && row.user_id !== only) || busy.has(row.user_id)) continue;
      busy.add(row.user_id);
      try { await runOne(row); } catch (e) { log.error(`lookup for ${row.user_id}: ${e.message}`); await db.mark(row.user_id, plain(e)).catch(() => {}); } finally { busy.delete(row.user_id); }
    }
  }
  return { run, runOne, credits };
}

export function lookupDb(pool) {
  const q = (t, v) => pool.query(t, v).then(r => r.rows);
  return {
    connected: () => q(`select user_id, secret_enc from public.integration_secrets where app = 'tracerfy' and status = 'connected'`),
    settings: async uid => (await q('select is_on, monthly_cap from public.lookup_settings where owner_id = $1', [uid]))[0],
    spent: async uid => Number((await q('select public.lookup_spent($1) n', [uid]))[0].n),
    people: uid => q('select * from public.lookup_due($1)', [uid]),
    recent: async (uid, days) => new Set((await q(`select contact_id || ':' || ref k from public.lookup_log where owner_id = $1 and kind = 'trace' and status <> 'failed' and created_at > now() - make_interval(days => $2)`, [uid, days])).map(r => r.k)),
    openRows: uid => q(`select id, kind, contact_id, ref, status, queue_id, created_at from public.lookup_log where owner_id = $1 and status in ('sending','waiting') order by created_at, id`, [uid]),
    unchecked: async uid => (await q(`select distinct s.value p from public.contact_suggestions s where s.owner_id = $1 and s.field = 'phone' and s.source like 'Tracerfy%' and s.status <> 'dismissed' and s.value ~ '^[0-9]{10}$'
        and not exists (select 1 from public.dnc_results d where d.owner_id = $1 and d.phone = s.value) and not exists (select 1 from public.lookup_log l where l.owner_id = $1 and l.kind = 'dnc' and l.ref = s.value and l.status <> 'failed')`, [uid])).map(r => r.p),
    add: async (uid, kind, cid, ref_, max) => (await q('insert into public.lookup_log (owner_id, kind, contact_id, ref, max_cost) values ($1,$2,$3,$4,$5) returning id', [uid, kind, cid, ref_, max]))[0].id,
    set: (ids, { status, queue = null, cost = null, detail = '' }) => q('update public.lookup_log set status = $2, queue_id = coalesce($3, queue_id), cost = coalesce($4, cost), detail = $5, updated_at = now() where id = any ($1::uuid[])', [ids, status, queue, cost, detail]),
    addCost: (id, n) => q('update public.lookup_log set cost = coalesce(cost, 0) + $2, updated_at = now() where id = $1', [id, n]),
    suggest: (uid, cid, value, source) => q(`insert into public.contact_suggestions (owner_id, contact_id, field, value, source, status) values ($1,$2,'phone',$3,$4,'open') on conflict do nothing`, [uid, cid, value, source]),
    dnc: (uid, phone, on, day) => q(`insert into public.dnc_results (owner_id, phone, on_list, checked_on, source) values ($1,$2,$3,$4,'Tracerfy') on conflict (owner_id, phone) do update set on_list = excluded.on_list, checked_on = excluded.checked_on, source = excluded.source where excluded.checked_on >= public.dnc_results.checked_on`, [uid, phone, on, day]),
    mark: (uid, err) => q(`update public.integration_secrets set last_error = $2, last_sync_at = case when $2::text is null then now() else last_sync_at end, updated_at = now() where user_id = $1 and app = 'tracerfy'`, [uid, err])
  };
}
