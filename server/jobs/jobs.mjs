/* Four scheduled chores as plain rules, so they run on this server without a model.
     node jobs.mjs expireds | tracker | missing | receipts
   With LIVE unset (the default) nothing is written anywhere: each job only prints what it would do,
   so it can run beside the scheduled task it replaces until the two agree. */
import { pathToFileURL } from 'node:url';

export const TZ = 'America/Detroit';
export const day = d => new Intl.DateTimeFormat('en-CA', { timeZone: TZ }).format(d);
export const addDays = (iso, n) => new Date(Date.parse(iso + 'T12:00:00Z') + n * 864e5).toISOString().slice(0, 10);
const MONTHS = 'Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec'.split(' ');
export const nice = iso => { const [y, m, d] = iso.split('-').map(Number); return `${MONTHS[m - 1]} ${d}, ${y}`; };
export const fromNice = s => { const m = String(s).match(/^([A-Z][a-z]{2})\w* (\d{1,2}), (\d{4})$/); return m ? `${m[3]}-${String(MONTHS.indexOf(m[1]) + 1).padStart(2, '0')}-${m[2].padStart(2, '0')}` : ''; };
/* Mail and sheet text stays text in a sheet, never a formula */
const safe = s => /^[=+\-@]/.test(String(s)) ? "'" + s : String(s);
const words = s => String(s || '').toLowerCase().normalize('NFD').replace(/[^a-z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim();
export const propertyKey = s => words(s).split(' ').slice(0, 2).join('-');

/* ---------- 1. Expired list reminder ---------- */
export async function expireds({ g, now, live, log }) {
  const mail = (await g.search('from:listings@flexmail.flexmls.com subject:expired newer_than:1d', 5))[0];
  if (!mail) return log('No new expired list.');
  const mark = `List ${mail.id}`;
  const had = await g.events({ q: mark, timeMin: new Date(now - 3 * 864e5).toISOString() });
  if (had.length) return log('Already reminded for this list.');
  const start = new Date(+now + 5 * 60e3), end = new Date(+start + 15 * 60e3);
  const ev = { summary: 'Open your new expireds list, then tell Claude', description: `Open the "Expired Listings" email from flexmls and get past its check.\n${mark}`,
    start: { dateTime: start.toISOString() }, end: { dateTime: end.toISOString() }, transparency: 'transparent', reminders: { useDefault: false, overrides: [{ method: 'popup', minutes: 0 }] } };
  if (live) await g.addEvent(ev);
  log(`${live ? 'Added' : 'Would add'} the reminder for the list from ${day(mail.at)}.`);
}

/* ---------- 2. Tracker autofill: Porchside, calendar and signatures. Closings, contracts from the deal
   desk and the 2027 HQ numbers stay with Claude, because the server can't read them. ---------- */
export const PORCHSIDE_SQL = `with w as (select data from public.workspaces where user_id::text = $1),
a as (select x, x->>'at' d, x->>'tid' tid, x->>'kind' kind, x->>'outcome' o, x->>'type' typ from w, jsonb_array_elements(w.data->'acts') x where x->>'at' >= $2 and x->>'at' < $3),
p as (select c->>'id' id, trim(concat(c->>'first',' ',c->>'last')) nm, false ex from w, jsonb_array_elements(w.data->'contacts') c union all select e->>'id', coalesce(nullif(e->>'owner',''),e->>'address'), true from w, jsonb_array_elements(w.data->'expireds') e)
select 'conv' what, d, count(distinct a.tid)::int n, string_agg(distinct coalesce(p.nm,'someone not in contacts'), ', ') who, 'conv-'||d key, null typ, null stage, null id from a left join p on p.id=a.tid where (o in ('conv','appt','attended') or kind in ('f2f','meeting')) and kind<>'email' and coalesce(p.nm,'')<>$4 group by d
union all select 'appt', d, 1, coalesce(p.nm,'?'), 'appt-'||(x->>'id'), typ, case when p.ex then 'expired' end, null from a left join p on p.id=a.tid where o='appt'
union all select 'lofty', d, 1, coalesce(p.nm,'?'), 'lofty-'||(x->>'id'), null, null, null from a left join p on p.id=a.tid where kind='lappt' and coalesce(p.nm,'')<>$4
union all select 'deal', case when g->>'stage' = 'Active' then g->>'updated' else g->>'created' end, 1, g->>'name', g->>'id', g->>'type', g->>'stage', null from w, jsonb_array_elements(w.data->'deals') g`;

export function porchsideLines(rows, from, today) {
  const inWindow = d => d && d >= from && d < today, out = [];
  const deals = rows.filter(r => r.what === 'deal');
  /* an appointment's side comes from that person's deal, or from their being an expired owner */
  const side = r => { if (r.stage === 'expired') return 'Listing'; const d = deals.find(x => x.who === r.who); return d ? (/buy/i.test(d.typ) ? 'Buyer' : 'Listing') : null; };
  for (const r of rows) {
    if (r.what === 'conv') { const names = r.who.split(', '); out.push([r.d, 'Conversations', r.n, 'Talked with ' + names.slice(0, 12).join(', ') + (names.length > 12 ? ` and ${names.length - 12} more` : ''), 'Porchside', r.key]); }
    else if (r.what === 'appt') { const s = side(r); out.push([r.d, `${s || 'Listing'} appointments set`, 1, r.who + (s ? '' : ' (side not set in Porchside)'), 'Porchside', r.key]); }
    else if (r.what === 'lofty') out.push([r.d, 'Not counted', 0, `Lofty recorded an appointment for ${r.who} but doesn't say what kind. Type it on the Daily Log if it was a listing or buyer appointment.`, 'Lofty, through Porchside', r.key]);
    else if (inWindow(r.d)) {
      if (/^appointment$/i.test(r.stage)) out.push([r.d, 'Listing appointments set', 1, `${r.who}: added in Porchside at the Appointment stage`, 'Porchside deals', 'lappt-' + r.key]);
      if (/^consult$/i.test(r.stage)) out.push([r.d, 'Buyer appointments set', 1, `${r.who}: added in Porchside at the Consult stage`, 'Porchside deals', 'bappt-' + r.key]);
      if (/^active$/i.test(r.stage) && !/buy/i.test(r.typ)) out.push([r.d, 'Listings live on MLS', 1, r.who, 'Porchside deals', 'live-' + r.key]);
    }
  }
  return out;
}
export function calendarLines(events, from, today, already) {
  const out = [];
  for (const e of events) {
    const t = e.summary || '';
    if (e.status !== 'confirmed' || /^prep:/i.test(t) || !/listing appointment|listing appt|buyer consult|buyer appointment/i.test(t)) continue;
    const side = /buyer/i.test(t) ? 'Buyer' : 'Listing';
    const made = day(new Date(e.created)), held = e.end?.dateTime ? day(new Date(e.end.dateTime)) : e.start?.date;
    const dup = already.some(l => /appointments set/.test(l[1]) && Math.abs(Date.parse(l[0]) - Date.parse(made)) <= 7 * 864e5 && words(t).includes(words(l[3].split(/[:(,]/)[0])));
    if (made >= from && made < today && !dup) out.push([made, `${side} appointments set`, 1, t, 'Calendar', 'set-' + e.id]);
    if (held >= from && held < today) out.push([held, `${side} appointments held`, 1, t, 'Calendar', 'held-' + e.id]);
  }
  return out;
}
/* "Jane Doe has signed <form> in <loop>" (dotloop). The owner's own signatures ("You have signed") don't count. */
export function signatureLines(mail, from, today, { ownListings = new Set(), me = '' } = {}) {
  const out = [], listed = new Set(ownListings);
  const parsed = mail.map(m => { const x = m.subject.match(/^(.*?) (?:has|have) signed (.+) in (.+)$/i); return x && { who: x[1].replace(/, Member$/i, '').trim(), form: x[2], loop: x[3].trim(), d: day(m.at) }; })
    .filter(x => x && x.who.toLowerCase() !== 'you' && words(x.who) !== words(me) && !/addendum|amendment|disclosure|w-?9/i.test(x.form));
  for (const x of parsed) if (/exclusive listing contract/i.test(x.form)) listed.add(propertyKey(x.loop));
  for (const x of parsed) {
    if (x.d < from || x.d >= today) continue;
    if (/exclusive listing contract/i.test(x.form)) out.push([x.d, 'Listings signed', 1, x.loop, 'Signature email', 'signed-' + propertyKey(x.loop)]);
    else if (/exclusive buyer agency/i.test(x.form)) { const last = words(x.who).split(' ').pop(); out.push([x.d, 'Buyers signed', 1, x.who, 'Signature email', 'buyer-' + last]); }
    else if (/purchase agreement/i.test(x.form) && !listed.has(propertyKey(x.loop))) out.push([x.d, 'Offers written', 1, x.loop, 'Signature email', 'offer-' + propertyKey(x.loop)]);
  }
  return out;
}
export function offerLines(sent, from, today) {
  return sent.map(m => { const x = m.subject.match(/^(?:re: )?offer to purchase\s*\(?(.+?)\)?$/i); return x && /^offer/i.test(m.subject) && [day(m.at), 'Offers written', 1, x[1], 'Sent mail', 'offer-' + propertyKey(x[1])]; })
    .filter(l => l && l[0] >= from && l[0] < today);
}
export async function tracker({ g, db, owner, sheet, me = '', now, live, log }) {
  const today = day(now), from = addDays(today, -8);
  const floor = from < '2026-12-28' ? '2026-12-28' : from;
  const existing = await g.get(sheet, "'Autofill log'!A5:H2000");
  const keys = new Map(existing.map((r, i) => [r[5], { row: i + 5, r }]).filter(([k]) => k));
  const rows = (await db.query(PORCHSIDE_SQL, [owner, floor, today, me])).rows;
  const lines = porchsideLines(rows, floor, today);
  const events = [];
  for (const q of ['listing appointment', 'listing appt', 'consult']) for (const e of await g.events({ q, timeMin: new Date(now - 8 * 864e5).toISOString(), timeMax: new Date(+now + 60 * 864e5).toISOString() })) if (!events.some(x => x.id === e.id)) events.push(e);
  lines.push(...calendarLines(events, floor, today, lines));
  const signed = await g.search('from:(dotloop.com OR docusign.net OR signnow.com) (signed OR completed) newer_than:9d', 100);
  /* Porchside deals carry the person's name, not the property, so his own listings come from the log */
  const ownListings = new Set([...keys.keys()].filter(k => k.startsWith('signed-')).map(k => k.slice(7)));
  lines.push(...signatureLines(signed, floor, today, { ownListings, me }));
  lines.push(...offerLines(await g.search('from:me subject:"Offer to Purchase" newer_than:9d', 50), floor, today));

  const fresh = [], updates = [];
  for (const l of lines) {
    const had = keys.get(l[5]);
    if (!had) {
      if (fresh.some(f => f[5] === l[5])) continue;
      if (l[5].startsWith('buyer-') && (await g.search(`"${l[3]}" "Exclusive Buyer Agency" older_than:9d newer_than:6m`, 1)).length) continue;
      fresh.push(l);
    } else if (l[5].startsWith('conv-') && Number(l[2]) > Number(had.r[2])) updates.push({ row: had.row, l });
  }
  const show = l => `${l[0]} ${l[1]} ${l[2]} (${l[5]})`;
  log(`${fresh.length} new lines, ${updates.length} higher counts.`); fresh.forEach(l => log('  ' + show(l))); updates.forEach(u => log('  update ' + show(u.l)));
  if (!live) return { fresh, updates };

  const [[next]] = await g.get(sheet, "'Autofill math'!BF1");
  if (!/^\d+$/.test(next) || +next < 5) throw new Error('The tracker did not give a next free log row.');
  const cells = l => [nice(l[0]), l[1], l[2], safe(l[3]), l[4], l[5], nice(today)];
  if (fresh.length) await g.set(sheet, `'Autofill log'!A${next}:G${+next + fresh.length - 1}`, fresh.map(cells));
  for (const u of updates) await g.set(sheet, `'Autofill log'!C${u.row}:D${u.row}`, [[u.l[2], safe(u.l[3])]]);
  const repeated = (await g.get(sheet, "'Autofill math'!BF2"))[0]?.[0];
  if (repeated !== '0') throw new Error('The tracker reports repeated keys. Nothing was put on the Daily Log.');
  await fillDailyLog({ g, sheet, log });
  return { fresh, updates };
}
export async function fillDailyLog({ g, sheet, log }) {
  const A1 = /^[A-Z]{1,3}[1-9]\d*$/;
  for (let pass = 0; pass < 2; pass++) {
    const list = (await g.get(sheet, "'Autofill math'!BE5:BG300")).filter(r => r[0] && r[0] !== 'none');
    if (!list.length) return;
    for (const [cell, value, last] of list) {
      if (!A1.test(cell) || !A1.test(last)) throw new Error('Unexpected cell address in the fill list.');
      const v = value === 'clear' ? '' : value;
      await g.set(sheet, `'Daily Log'!${cell}`, [[v]]);
      await g.set(sheet, `'Autofill math'!${last}`, [[v]]);
    }
    log(`Filled ${list.length} Daily Log cells.`);
  }
}

/* ---------- 3. Missing info: the person's own signature, and the Lofty export. Suggestions only. ---------- */
const FREE = /\b(realty|realtor|brokerage|title|mortgage|lending|office|llc|inc|team|keller|re\/max|exp)\b/i;
export function ownText(text) {
  const cut = String(text).split(/\n(?:\s*>|On .{5,120} wrote:|-{2,}\s*(?:Original|Forwarded)|From: )/)[0];
  return cut.trimEnd().split('\n').slice(-12).join('\n');
}
export function fromSignature(text, name) {
  const sig = ownText(text), out = {};
  if (!words(sig).includes(words(name).split(' ')[0]) || FREE.test(sig)) return out;
  const phones = [...new Set([...sig.matchAll(/(?<!\d)(?:\+?1[ .-]?)?\(?([2-9]\d{2})\)?[ .-]?(\d{3})[ .-]?(\d{4})(?!\d)/g)].map(m => m[1] + m[2] + m[3]))];
  if (phones.length === 1) out.phone = phones[0];
  const a = sig.match(/\b\d{1,6} [A-Za-z0-9 .']{3,40}\b(?:St|Street|Ave|Avenue|Rd|Road|Dr|Drive|Ln|Lane|Ct|Court|Blvd|Way|Pl|Place|Cir|Circle)\b\.?,?\s*(?:(?:Apt|Unit|#)\s*\w+,?\s*)?[A-Za-z .]{3,30},?\s*MI\s*\d{5}/i);
  if (a) out.address = a[0].replace(/\s+/g, ' ');
  return out;
}
export async function missing({ g, db, owner, loftySheet, now, live, log }) {
  const ws = (await db.query('select data from public.workspaces where user_id::text = $1', [owner])).rows[0];
  const seen = new Set((await db.query("select contact_id, field from public.contact_suggestions where owner_id::text = $1 and found_at > now() - interval '60 days'", [owner])).rows.map(r => r.contact_id + ':' + r.field));
  const tier = c => c.tier === '1st' ? 0 : c.pastClient ? 1 : c.tier === '2nd' ? 2 : c.tier ? 3 : 9;
  const picks = (ws?.data?.contacts || []).filter(c => tier(c) < 9 && !c.dnc && !/referral partner|vendor partner/i.test(String(c.tags || '')) && (!c.address || !c.phone || !c.email) && c.first && c.last)
    .sort((a, b) => tier(a) - tier(b)).slice(0, 40);
  const lofty = await g.get(loftySheet, 'A1:E5000');
  let found = 0;
  for (const c of picks) {
    const name = `${c.first} ${c.last}`.trim(), got = {};
    const hits = lofty.filter(r => words(`${r[1]} ${r[2]}`) === words(name));
    if (hits.length === 1 && /^[^\s@]+@[^\s@]+\.[a-z]{2,}$/i.test(hits[0][4] || '')) got.email = [hits[0][4].toLowerCase(), 'Lofty export'];
    const mail = await g.search(`from:("${name.replace(/"/g, '')}")`, 5);
    for (const m of mail) {
      const x = m.from.match(/^"?([^"<]*?)"?\s*<([^>]+)>$/);
      if (!x || words(x[1]) !== words(name)) continue;
      const src = `their email, ${nice(day(m.at))}`;
      if (!got.email) got.email = [x[2].toLowerCase(), src];
      for (const [k, v] of Object.entries(fromSignature(m.text, name))) if (!got[k]) got[k] = [v, src];
    }
    for (const [field, [value, source]] of Object.entries(got)) {
      if (c[field] || seen.has(c.id + ':' + field)) continue;
      found++;
      if (live) await db.query('insert into public.contact_suggestions (owner_id, contact_id, field, value, source) values ($1,$2,$3,$4,$5) on conflict do nothing', [owner, c.id, field, value, source]);
    }
  }
  log(`${live ? 'Saved' : 'Would save'} ${found} suggestions for ${picks.length} people checked.`);
  return found;
}

/* ---------- 4. Receipts: known business vendors only. Anything it can't read gets a question. ---------- */
export const VENDORS = [
  { from: /gmaronline\.com/i, vendor: 'GMAR', category: 'Other expenses: association and MLS dues', business: 'Real estate (LPT)' },
  { from: /hostinger\.com/i, vendor: 'Hostinger', category: 'Other expenses: website and domains', business: 'Not sure yet' },
  { from: /vercel\.com/i, vendor: 'Vercel', category: 'Other expenses: software and hosting', business: 'Shared across apps' },
  { from: /postgrid\.com|Tracerfy/i, vendor: null, category: 'Advertising', business: 'Real estate (LPT)' },
  { from: /lofty\.com|metricool\.com|descript\.com|signnow\.com|docusign\.(net|com)|canva\.com/i, vendor: null, category: 'Other expenses: software and hosting', business: 'Real estate (LPT)' },
  { from: /supabase\.com|neon\.tech|resend\.com/i, vendor: null, category: 'Other expenses: software and hosting', business: 'Not sure yet' },
  { from: /inspectordata\.com/i, vendor: 'InspectorData', category: 'Other expenses: software and hosting', business: 'Not sure yet' },
  { from: /lpt\.com|lptrealty\.com/i, vendor: 'LPT Realty', category: 'Other expenses: association and MLS dues', business: 'Real estate (LPT)' },
  { from: /michigan\.gov/i, vendor: 'State of Michigan', category: 'Taxes and licenses', business: 'Not sure yet' },
  { from: /vistaprint\.com/i, vendor: 'Vistaprint', category: 'Advertising', business: 'Real estate (LPT)' },
  { from: /stripe\.com/i, vendor: null, category: 'Other expenses: software and hosting', business: 'Not sure yet' }
];
export function amountIn(text) {
  const t = String(text).replace(/\s+/g, ' ');
  for (const re of [/you paid \$([\d,]+\.\d\d)/i, /amount (?:paid|charged)\s*:?\s*\$([\d,]+\.\d\d)/i, /your \$([\d,]+\.\d\d)(?: USD)? payment/i, /payment of \$([\d,]+\.\d\d)/i, /total(?: paid| charged| amount)?\s*:?\s*(?:USD\s*)?\$([\d,]+\.\d\d)/i]) {
    const m = t.match(re); if (m) return Number(m[1].replace(/,/g, ''));
  }
  return null;
}
/* Gmail's web links carry the thread id as a number, the API gives it in hex */
export const gmailNumber = id => /^[0-9a-f]{10,}$/i.test(id) ? BigInt('0x' + id).toString() : String(id);
export function receiptRow(m) {
  const v = VENDORS.find(x => x.from.test(m.from));
  const all = m.subject + ' ' + m.text;
  if (!v || /\b(declined|failed|past due|unsuccessful|quote|upcoming|will be charged|reminder)\b/i.test(m.subject)) return null;
  const amount = amountIn(all);
  if (amount === 0) return null;
  if (amount === null && !/receipt|payment/i.test(m.subject)) return null;
  const name = v.vendor || m.from.replace(/\s*<.*$/, '').replace(/"/g, '') || m.from;
  const refund = /refund|credit issued/i.test(m.subject);
  const question = amount === null ? "I couldn't read the amount. What was it?" : v.business === 'Not sure yet' ? 'Which business was this for?' : '';
  const link = `https://mail.google.com/mail/?authuser=0#all/thread-f:${gmailNumber(m.threadId)}`;
  return [day(m.at), safe(name), safe(m.subject.slice(0, 90)), amount === null ? '' : refund ? -amount : amount, v.category, v.business, link, question, ''];
}
export async function receipts({ g, sheet, now, live, log }) {
  const done = await g.get(sheet, 'Receipts!A2:I2000');
  const have = new Set(done.map(r => `${r[1]}|${fromNice(r[0]) || r[0]}|${Number(String(r[3]).replace(/[$,]/g, ''))}`));
  const links = done.map(r => r[6] || '').join(' ');
  const mail = await g.search('subject:(receipt OR invoice OR "payment confirmation" OR "order confirmation" OR "payment received" OR renewal OR refund) newer_than:14d', 60);
  const rows = [];
  for (const m of mail.sort((a, b) => a.at - b.at)) {
    const row = receiptRow(m);
    if (!row || links.includes(m.threadId) || links.includes(m.id) || links.includes(gmailNumber(m.threadId)) || have.has(`${row[1]}|${row[0]}|${row[3]}`)) continue;
    rows.push(row);
  }
  log(`${rows.length} new receipts.`); rows.forEach(r => log(`  ${r[0]} ${r[1]} ${r[3]}`));
  if (live && rows.length) await g.set(sheet, `Receipts!A${done.length + 2}:I${done.length + 1 + rows.length}`, rows);
  return rows;
}

async function main() {
  const name = process.argv[2], jobs = { expireds, tracker, missing, receipts };
  if (!jobs[name]) { console.error('Use: node jobs.mjs expireds|tracker|missing|receipts'); process.exit(1); }
  const e = process.env, pg = (await import('pg')).default, { google } = await import('./google.mjs');
  const db = new pg.Client({ connectionString: e.DATABASE_URL }); await db.connect();
  const g = google({ clientId: e.GOOGLE_CLIENT_ID, clientSecret: e.GOOGLE_CLIENT_SECRET, tokenFile: e.TOKEN_FILE });
  const sheet = { tracker: e.TRACKER_SHEET, receipts: e.RECEIPTS_SHEET }[name];
  try { await jobs[name]({ g, db, owner: e.PORCHSIDE_OWNER_ID, sheet, loftySheet: e.LOFTY_SHEET, me: e.OWNER_NAME || '', now: new Date(), live: e.LIVE === '1', log: console.log }); }
  finally { await db.end(); }
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main().catch(e => { console.error(String(e.message || e).slice(0, 200)); process.exit(1); });
