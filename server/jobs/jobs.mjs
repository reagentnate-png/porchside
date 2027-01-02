/* Four scheduled chores as plain rules, so they run on this server without a model.
     node jobs.mjs expireds | tracker | missing | receipts
   With LIVE unset (the default) nothing is written anywhere: each job only prints what it would do,
   so it can run beside the scheduled task it replaces until the two agree. */
import { pathToFileURL } from 'node:url';
import { pdfText, mileage, expenses } from './gridwise.mjs';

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

/* ---------- 4. Bookkeeping from mail. Known vendors are logged, new ones are asked about once and
   remembered, private spending is left out, and commission statements go to Income. ---------- */
const RE = 'Real estate (LPT)', SOFT = 'Other expenses: software and hosting', WEB = 'Other expenses: website and domains', DUES = 'Other expenses: association and MLS dues', UNSURE = 'Not sure yet';
export const VENDORS = [
  { from: /gmaronline\.com/i, vendor: 'GMAR', word: /\bgmar\b/i, category: DUES, business: RE },
  { from: /hostinger\.com/i, vendor: 'Hostinger', word: /hostinger/i, category: WEB, business: UNSURE },
  { from: /vercel\.com/i, vendor: 'Vercel', word: /vercel/i, category: SOFT, business: 'Shared across apps' },
  { from: /postgrid|tracerfy/i, word: /postgrid|tracerfy/i, vendor: null, category: 'Advertising', business: RE },
  { from: /lofty\.com|metricool\.com|descript\.com|signnow\.com|docusign\.(net|com)|canva\.com/i, word: /lofty|metricool|descript|signnow|docusign|canva/i, vendor: null, category: SOFT, business: RE },
  { from: /supabase\.com|neon\.tech|resend\.com/i, word: /supabase|neon\.tech|resend/i, vendor: null, category: SOFT, business: UNSURE },
  { from: /inspectordata\.com/i, vendor: 'InspectorData', word: /inspectordata/i, category: SOFT, business: 'Nexus Real Property Inspections' },
  { from: /lpt\.com|lptrealty\.com/i, vendor: 'LPT Realty', word: /\blpt\b/i, category: DUES, business: RE },
  { from: /michigan\.gov/i, vendor: 'State of Michigan', category: 'Taxes and licenses', business: UNSURE },
  { from: /fiserv\.com/i, text: /MiBusiness/i, vendor: 'State of Michigan (MiBusiness Registry)', category: 'Taxes and licenses', business: UNSURE },
  { from: /vistaprint\.com/i, vendor: 'Vistaprint', word: /vistaprint/i, category: 'Advertising', business: RE }
];
const SITES = [[/porchsidecrm|\bKVM ?\d/i, 'Porchside CRM'], [/stakeoutcre/i, 'Stakeout CRE'], [/getshacklesoff/i, 'Shackles Off'], [/reagentnathaniel/i, RE]];
/* Private spending is never written down or asked about. Which senders count is the owner's own
   setting on the server (PRIVATE_WORDS, comma separated), not part of this code. Health is always left out. */
const HEALTH = /pharmacy|medical|dental|clinic|hospital/i;
const isPrivate = (text, list) => { const t = String(text).toLowerCase(), c = t.replace(/\s+/g, ''); return HEALTH.test(t) || list.some(w => w && (t.includes(w) || c.includes(w))); };
/* One vendor sells both business and private things, so each order is asked about */
const EVERY_TIME = /amazon\.com|walmart|target\.com|ebay|apple\.com|paypal|venmo|cash\.app|google\.com/i;
const PARTLY = [[/xfinity|comcast|verizon|t-mobile|att\.com/i, 'Utilities (phone and internet)'], [/progressive|geico|allstate|statefarm|state farm/i, 'Insurance'], [/parking|shell\.|speedway|\bbp\.com/i, 'Car and truck']];
const NOT_PAID = /\b(declined|failed|past due|unsuccessful|quote|estimate|upcoming|will be charged|reminder|expir\w*|trial|pre-?approv\w*|cart)\b/i;

export function amountIn(text) {
  const t = String(text).replace(/\s+/g, ' ');
  for (const re of [/you paid \$([\d,]+\.\d\d)/i, /(?:amount|payment) (?:paid|charged|received)\s*:?\s*\$?\s*([\d,]+\.\d\d)/i, /payment amount\s*:?\s*\$\s*([\d,]+\.\d\d)/i,
    /your \$([\d,]+\.\d\d)(?: USD)? payment/i, /payment of \$([\d,]+\.\d\d)/i, /\b(?:grand |order )?total(?: paid| charged| amount)?\s*:?\s*(?:USD\s*)?\$([\d,]+\.\d\d)/i,
    /\bcharged?(?: of)?\s*\$([\d,]+\.\d\d)/i, /\breceipt\s+\$([\d,]+\.\d\d)/i]) {
    const m = t.match(re); if (m) return Number(m[1].replace(/,/g, ''));
  }
  return null;
}
/* Gmail's web links carry ids as numbers, the API gives them in hex */
export const gmailNumber = id => /^[0-9a-f]{10,}$/i.test(id) ? BigInt('0x' + id).toString() : String(id);
const mailLink = m => `https://mail.google.com/mail/?authuser=0#all/thread-f:${gmailNumber(m.threadId)}|msg-f:${gmailNumber(m.id)}`;
const nameOf = from => from.replace(/\s*<.*$/, '').replace(/"/g, '').trim() || (from.match(/@([\w.-]+)/) || [, from])[1];
/* The key a remembered answer is filed under: the sender's domain, or the merchant behind a shared payment processor */
export function vendorKey(m) {
  const domain = ((m.from.match(/@([\w.-]+?)>?\s*$/) || [])[1] || m.from).toLowerCase().split('.').slice(-2).join('.');
  if (/^(stripe\.com|paddle\.com|fiserv\.com|squareup\.com|shopify\.com)$/.test(domain)) return `${domain}:${words(nameOf(m.from))}`;
  return domain;
}
/* What a message is: null (nothing to record), { income } , { row } for Receipts, or { review } for him to answer */
export function classify(m, rules = new Map(), priv = []) {
  const who = m.from + ' ' + m.subject, link = mailLink(m), date = day(m.at);
  const subject = safe(m.subject.replace(/\d{9,}/g, '…').slice(0, 90));
  if (/@lpt\.com/i.test(m.from) && /invoice for .* closing on/i.test(m.subject)) {
    const p = m.subject.match(/invoice for (.+?),? - closing on (.+)$/i) || [, m.subject, ''];
    return { income: [date, safe(p[1]), p[2], '', link, 'LPT commission statement. The amount is in the attached PDF.'] };
  }
  /* Anthropic's account mail is not read; those charges come in from a card statement */
  if (/anthropic\.com/i.test(m.from) || isPrivate(who, priv) || NOT_PAID.test(m.subject)) return null;
  const key = vendorKey(m), rule = rules.get(key);
  if (rules.has('msg:' + gmailNumber(m.id)) || rule?.business === 'Personal') return null;
  const all = m.subject + ' ' + m.text, amount = amountIn(all);
  if (amount === 0) return null;
  const known = VENDORS.find(v => v.from.test(m.from) && (!v.text || v.text.test(all)));
  const saysPaid = /receipt|payment (received|successful|confirmation)|paid/i.test(m.subject);
  if (amount === null && !(known && /receipt|payment/i.test(m.subject)) && !/receipt|invoice|payment (received|successful|confirmation)/i.test(m.subject)) return null;
  const name = safe(known?.vendor || nameOf(m.from));
  const value = amount === null ? '' : /refund|credit issued/i.test(m.subject) ? -amount : amount;
  const note = /\b[2-9][ -]years?\b|\b\d{2} months\b/i.test(all) ? 'Paid up front for more than a year. Ask your preparer how to count it.' : '';
  if (rule || known) {
    let business = rule?.business || known.business, category = rule?.category || known?.category || SOFT;
    if (!rule && known?.vendor === 'Hostinger') { const s = SITES.find(x => x[0].test(all)); if (s) business = s[1]; if (/\bKVM|server|VPS/i.test(all)) category = SOFT; }
    const question = amount === null ? "I couldn't read the amount. What was it?" : business === UNSURE ? 'Which business was this for?' : '';
    return { row: [date, name, subject, value, category, business, link, question, note] };
  }
  /* A new vendor: advertising mail is not proof of a payment */
  if ((m.labels || []).includes('CATEGORY_PROMOTIONS') && !saysPaid) return null;
  const part = PARTLY.find(x => x[0].test(who));
  return { review: [date, name, subject, value, link, '', part ? part[1] : '', part ? 'New. Partly business? Your preparer sets the share.' : EVERY_TIME.test(m.from) ? 'Asked each time: this seller is used for both.' : 'New vendor. Your answer is remembered.', key], everyTime: EVERY_TIME.test(m.from) };
}
export function receiptRow(m, rules, priv) { const c = classify(m, rules, priv); return c?.row || null; }

/* Mileage and out-of-app expenses from the Gridwise reports in the mail. Only mail from Gridwise, or forwarded from the
   owner's own addresses (GRIDWISE_FROM on the server), is believed, and a report whose rows don't add up is not written. */
export async function gridwise({ g, since = '', from = [], log }) {
  const mail = await g.search(`subject:"Gridwise Earnings Report" ${since ? 'after:' + since : 'newer_than:14d'}`, 20);
  const out = { days: new Map(), spent: [], earned: [] };
  for (const m of mail.sort((a, b) => a.at - b.at)) {
    const sender = ((m.from.match(/<([^>]+)>/) || [, m.from])[1] || '').trim().toLowerCase();
    if (!/@gridwise\.io$/.test(sender) && !from.includes(sender)) continue;
    for (const f of m.files || []) {
      if (!/\.pdf$/i.test(f.name)) continue;
      const text = pdfText(await g.attachment(m.id, f.id));
      if (/Mileages? Report/i.test(f.name)) {
        const r = mileage(text), sum = r.rows.reduce((a, x) => a + x.miles, 0);
        if (r.total === null || Math.abs(sum - r.total) > 0.5) { log("A mileage report didn't add up to its own total, so it was left out."); continue; }
        const byDay = new Map();
        for (const x of r.rows) { const d = byDay.get(x.date); if (d) { d.miles = Math.round((d.miles + x.miles) * 10) / 10; d.hours += x.hours; } else byDay.set(x.date, { ...x }); }
        for (const [k, v] of byDay) out.days.set(k, v);
      } else if (/Expenses? Report/i.test(f.name)) {
        for (const x of expenses(text)) out.spent.push({ ...x, link: mailLink(m), key: `gw:${x.date}:${x.amount}` });
      } else if (/Earnings Report/i.test(f.name)) {
        const total = Number(((text.match(/\$([\d,]+\.\d\d) Earnings\b/) || [])[1] || '0').replace(/,/g, ''));
        if (total > 0) out.earned.push([day(m.at), 'Gig driving (Gridwise)', '', total, mailLink(m), 'From the Gridwise earnings report.']);
      }
    }
  }
  return out;
}

/* One row per day. What he types in "Business miles" and "Where and why" stays when a new report comes in. */
export function mileageRows(existing, days) {
  const kept = new Map(existing.filter(r => r[0]).map(r => [anyDate(r[0]) || r[0], r]));
  for (const [date, d] of days) {
    const old = kept.get(date) || [];
    const check = d.hours > 24 ? `Tracking ran ${Math.round(d.hours)} hours, so this likely includes personal or commute miles. Enter business miles.` : '';
    kept.set(date, [date, d.miles, Math.round(d.hours * 10) / 10, d.rate, check, old[5] ?? '', old[6] ?? '']);
  }
  return [...kept.keys()].sort().map((k, i) => { const r = kept.get(k), at = i + 2; return [anyDate(r[0]) || r[0], r[1], r[2], r[3], r[4] || '', r[5] ?? '', r[6] ?? '', `=IF(F${at}="",B${at},F${at})`, `=ROUND(H${at}*D${at}/100,2)`]; });
}

const QUERY = '{category:purchases subject:(receipt OR invoice OR "payment confirmation" OR "order confirmation" OR "payment received" OR "payment successful" OR renewal OR refund) "you paid" "amount paid"} -from:me -from:anthropic.com';
const num = v => v === '' || v === undefined ? '' : Number(String(v).replace(/[$,]/g, '').replace(/^\((.*)\)$/, '-$1'));
export const anyDate = v => { const us = String(v).match(/^(\d{1,2})\/(\d{1,2})\/(\d{2,4})$/); return us ? `${us[3].length === 2 ? '20' : ''}${us[3]}-${us[1].padStart(2, '0')}-${us[2].padStart(2, '0')}` : fromNice(v) || (/^\d{4}-\d{2}-\d{2}$/.test(v) ? v : ''); };
const near = (a, b) => Math.abs(Date.parse(a) - Date.parse(b)) <= 3 * 864e5;
const merchant = d => words(String(d).replace(/\b(sq|tst|pos|purchase|debit|card|recurring|checkcard)\b|\d+/gi, ' ')).split(' ').slice(0, 2).join(' ');
const title = s => s.replace(/\b\w/g, c => c.toUpperCase());
const NOT_PURCHASE = /payment thank|autopay|online payment|transfer|zelle|direct dep|deposit|payroll|\batm\b|interest charge/i;

/* Lines he pastes from a bank or card export: date, description, amount. Covers what email never shows. */
export function statement(lines, { rules, receipts: booked, priv = [] }) {
  const amounts = lines.map(l => num(l[2])).filter(n => typeof n === 'number' && n);
  const flip = amounts.filter(n => n < 0).length > amounts.length / 2 ? -1 : 1;
  const free = booked.map(r => ({ date: anyDate(r[0]), amount: num(r[3]), from: r[6] })).filter(r => r.from !== 'Statement');
  const rows = [], ask = new Map();
  const status = lines.map(([when, text = '', raw, was = '']) => {
    if (was && was !== 'Waiting') return was;
    const date = anyDate(when), amount = typeof num(raw) === 'number' ? Math.round(num(raw) * flip * 100) / 100 : NaN;
    if (!text && !when) return '';
    if (!date || !amount) return "Couldn't read this line";
    if (NOT_PURCHASE.test(text)) return 'Not a purchase';
    if (isPrivate(text, priv)) return 'Personal';
    const same = free.findIndex(r => r.amount === amount && near(r.date, date));
    if (same >= 0) { free.splice(same, 1); return 'Already on Receipts'; }
    const key = 'stmt:' + merchant(text), known = VENDORS.find(v => v.word?.test(text)), rule = rules.get(key);
    if (rule?.business === 'Personal') return 'Personal';
    const business = rule?.business || known?.business, category = rule?.category || known?.category || SOFT;
    if (business) { rows.push([date, safe(known?.vendor || title(merchant(text))), 'Card or bank statement', amount, category, business, 'Statement', business === UNSURE ? 'Which business was this for?' : '', '']); return 'Booked'; }
    const a = ask.get(key) || { date, n: 0, total: 0 }; a.n++; a.total = Math.round((a.total + amount) * 100) / 100; ask.set(key, a);
    return 'Waiting';
  });
  const review = [...ask].map(([key, a]) => [a.date, safe(title(key.slice(5))), `${a.n} charge${a.n === 1 ? '' : 's'} on your statement`, a.total, 'Statement tab', '', '', 'From your statement. Your answer is remembered.', key]);
  return { rows, review, status };
}
const msgIds = rows => new Set(rows.flatMap(r => [...r.join(' ').matchAll(/msg-f:(\d+)/g)].map(x => x[1])));

export async function receipts({ g, sheet, now, live, log, since = '', priv = [], gridFrom = [] }) {
  const done = await g.get(sheet, 'Receipts!A2:I3000');
  const held = await g.get(sheet, "'To review'!A2:I1000"), waiting = held.filter(r => r.some(Boolean));
  const ruleRows = (await g.get(sheet, "'Vendor rules'!A2:D1000")).filter(r => r[0]);
  const income = await g.get(sheet, 'Income!A2:F1000');
  const lines = await g.get(sheet, 'Statement!A2:D5000');
  const rules = new Map(ruleRows.map(r => [r[0], { business: r[2], category: r[3] }]));
  const newRules = [], rows = [], open = [];

  /* 1. Take his answers first: one answer settles every waiting row from that vendor */
  const iso = v => fromNice(v) || v;
  for (const r of waiting) { const [date, vendor, , , link, business, category, why, key] = r; if (!business) continue;
    const once = /Asked each time/.test(why || '');
    if (!once && key && !rules.has(key)) { rules.set(key, { business, category }); newRules.push([key, vendor, business, category || '']); }
    else if (business === 'Personal') { const id = (String(link).match(/msg-f:(\d+)/) || [])[1]; if (id) { rules.set('msg:' + id, { business }); newRules.push(['msg:' + id, vendor, business, '']); } }
  }
  for (const r of waiting) { const [date, vendor, what, amount, link, own, cat, why, key] = r;
    if (String(key).startsWith('stmt:')) continue;
    const rule = /Asked each time/.test(why || '') ? null : rules.get(key);
    const business = own || rule?.business, category = cat || rule?.category || SOFT;
    if (!business) { open.push([iso(date), vendor, what, num(amount), link, own || '', cat || '', why || '', key || '']); continue; }
    if (business !== 'Personal') rows.push([iso(date), safe(vendor), safe(what), num(amount), category, business, link, amount === '' || amount === undefined ? "I couldn't read the amount. What was it?" : '', '']);
  }

  /* 2. Read the mail */
  const seen = msgIds([...done, ...waiting, ...income]);
  /* Rows with only a thread link (added by hand or by the earlier logger) also block that thread */
  const threadPaid = new Set(done.filter(r => r[6] && !/msg-f:\d/.test(r[6])).flatMap(r => { const t = (r[6].match(/thread-f:(\d+)/) || [])[1]; return [`${t}|${num(r[3])}`, `${t}|`]; }));
  const have = new Set([...done, ...rows].map(r => `${r[1]}|${iso(r[0])}|${num(r[3])}`));
  const mail = await g.search(`${QUERY} ${since ? 'after:' + since : 'newer_than:14d'}`, since ? 2000 : 150);
  const incomeRows = [];
  for (const m of mail.sort((a, b) => a.at - b.at)) {
    const id = gmailNumber(m.id);
    if (seen.has(id)) continue;
    const c = classify(m, rules, priv); if (!c) continue;
    if (c.income) { incomeRows.push(c.income); continue; }
    const item = c.row || c.review, amount = item[3];
    if (done.some(r => r[6] === 'Statement' && num(r[3]) === amount && near(anyDate(r[0]), item[0]))) continue;
    if (threadPaid.has(`${gmailNumber(m.threadId)}|${amount}`)) continue;
    const twin = `${item[1]}|${item[0]}|${amount}`;
    if (have.has(twin)) {
      if (done.some(r => `${r[1]}|${iso(r[0])}|${num(r[3])}` === twin) || amount === '') continue;
      open.push([item[0], item[1], item[2], amount, mailLink(m), '', c.row ? c.row[4] : '', 'Asked each time: may be a second email for a charge already listed.', vendorKey(m)]);
      continue;
    }
    have.add(twin);
    if (c.row) rows.push(c.row); else open.push(c.review);
  }

  const st = statement(lines, { rules, receipts: [...done, ...rows], priv });
  rows.push(...st.rows);
  /* keep what he typed on a statement row that is still unanswered */
  for (const r of st.review) { const typed = waiting.find(w => w[8] === r[8]); if (typed) { r[5] = typed[5] || ''; r[6] = typed[6] || ''; } }
  open.push(...st.review.filter(r => !rules.has(r[8])));
  const gw = await gridwise({ g, since, from: gridFrom, log });
  for (const x of gw.spent) {
    if (rules.has(x.key) || waiting.some(w => w[8] === x.key) || open.some(o => o[8] === x.key) || [...done, ...rows].some(r => iso(r[0]) === x.date && num(r[3]) === x.amount)) continue;
    open.push([x.date, 'Gridwise expense', safe(x.note), x.amount, x.link, '', '', 'From your Gridwise expenses. What was it for?', x.key]);
  }
  incomeRows.push(...gw.earned.filter(e => !income.some(i => i[4] === e[4])));
  const miles = gw.days.size ? mileageRows(await g.get(sheet, 'Mileage!A2:G3000'), gw.days) : [];
  if (gw.days.size) log(`Mileage: ${gw.days.size} days, ${[...gw.days.values()].reduce((a, d) => a + d.miles, 0).toFixed(1)} miles, ${[...gw.days.values()].filter(d => d.hours > 24).length} with tracking left on over a day.`);
  log(`${rows.length} new receipts, ${open.length} waiting for an answer, ${incomeRows.length} commission statements.`);
  if (!since || !live) rows.forEach(r => log(`  ${r[0]} ${r[1]} ${r[3]} | ${r[5]}`));
  if (!live) open.forEach(r => log(`  ask: ${r[1]} ${r[3]}`));
  if (live) {
    const put = (tab, col, at, list) => list.length ? g.set(sheet, `${tab}!A${at}:${col}${at + list.length - 1}`, list) : null;
    await put('Receipts', 'I', done.length + 2, rows);
    await put("'Vendor rules'", 'D', ruleRows.length + 2, newRules);
    await put('Income', 'F', income.length + 2, incomeRows);
    await put('Mileage', 'I', 2, miles);
    const blank = Array.from({ length: Math.max(0, held.length - open.length) }, () => Array(9).fill(''));
    await put("'To review'", 'I', 2, [...open, ...blank]);
    await put('Statement', 'D', 2, lines.map((l, i) => [l[0] ?? '', l[1] ?? '', l[2] ?? '', st.status[i]]));
  }
  return rows;
}

async function main() {
  const name = process.argv[2], jobs = { expireds, tracker, missing, receipts };
  if (!jobs[name]) { console.error('Use: node jobs.mjs expireds|tracker|missing|receipts'); process.exit(1); }
  const e = process.env, pg = (await import('pg')).default, { google } = await import('./google.mjs');
  const since = process.env.SINCE || '';
  const db = new pg.Client({ connectionString: e.DATABASE_URL }); await db.connect();
  const g = google({ clientId: e.GOOGLE_CLIENT_ID, clientSecret: e.GOOGLE_CLIENT_SECRET, tokenFile: e.TOKEN_FILE });
  const sheet = { tracker: e.TRACKER_SHEET, receipts: e.RECEIPTS_SHEET }[name];
  try { await jobs[name]({ g, db, owner: e.PORCHSIDE_OWNER_ID, sheet, loftySheet: e.LOFTY_SHEET, me: e.OWNER_NAME || '', now: new Date(), live: e.LIVE === '1', log: console.log, since, gridFrom: [e.JOBS_EMAIL || '', ...(e.GRIDWISE_FROM || '').split(',')].map(x => x.trim().toLowerCase()).filter(Boolean), priv: (e.PRIVATE_WORDS || '').toLowerCase().split(',').map(x => x.trim()).filter(Boolean) }); }
  finally { await db.end(); }
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main().catch(e => { console.error(String(e.message || e).slice(0, 200)); process.exit(1); });
