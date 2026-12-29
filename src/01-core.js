'use strict';
/* ============================================================
   Porchside: core (state, storage, math, sample data)
   Everything lives in this browser (localStorage). Nothing is sent
   anywhere except optional address lookups you start yourself.
   ============================================================ */
const KEY = 'porchside-v1';
const OLD_KEYS = ['stakeout-res-v1'];
const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const uid = () => Math.random().toString(36).slice(2, 10);
const fmt$ = n => '$' + Math.round(n || 0).toLocaleString();
const fmtK = n => { n = Math.round(n || 0); return Math.abs(n) >= 1e6 ? '$' + (n / 1e6).toFixed(2).replace(/\.?0+$/, '') + 'M' : Math.abs(n) >= 1000 ? '$' + (n / 1000).toFixed(n >= 1e5 ? 0 : 1).replace(/\.0$/, '') + 'K' : '$' + n; };
const pct = n => (Math.round(n * 10) / 10) + '%';
const clamp = (n, a, b) => Math.max(a, Math.min(b, n));

/* ---------- dates (local, YYYY-MM-DD) ---------- */
const pad2 = n => String(n).padStart(2, '0');
const iso = d => d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate());
const today = () => iso(new Date());
const parseD = s => { if (!s) return null; const m = String(s).match(/^(\d{4})-(\d{2})-(\d{2})/); return m ? new Date(+m[1], m[2] - 1, +m[3]) : null; };
const addDays = (s, n) => { const d = parseD(s) || new Date(); d.setDate(d.getDate() + n); return iso(d); };
const daysBetween = (a, b) => Math.round((parseD(b) - parseD(a)) / 864e5);
const ago = s => { if (!s) return 'never'; const n = daysBetween(s, today()); return n <= 0 ? 'today' : n === 1 ? 'yesterday' : n < 60 ? n + 'd ago' : Math.round(n / 30) + 'mo ago'; };
const niceDate = s => { const d = parseD(s); return d ? d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' }) : ''; };
/* Normalise many date spellings (12/18/2024, 2024-12-18, 12/18, Dec 18 2024) to YYYY-MM-DD or MM-DD */
function normDate(v) {
  v = String(v || '').trim(); if (!v) return '';
  let m;
  if ((m = v.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/))) return m[1] + '-' + pad2(m[2]) + '-' + pad2(m[3]);
  if ((m = v.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{2,4})$/))) { let y = +m[3]; if (y < 100) y += y > 40 ? 1900 : 2000; return y + '-' + pad2(m[1]) + '-' + pad2(m[2]); }
  if ((m = v.match(/^(\d{1,2})[/-](\d{1,2})$/))) return '--' + pad2(m[1]) + '-' + pad2(m[2]);
  const d = new Date(v); return isNaN(d) ? '' : iso(d);
}
/* Next birthday date (YYYY-MM-DD) from a stored birthday (YYYY-MM-DD or --MM-DD) */
function nextBirthday(b) {
  if (!b) return null; const m = b.match(/(\d{2})-(\d{2})$/); if (!m) return null;
  const t = new Date(); const y = t.getFullYear();
  let d = new Date(y, m[1] - 1, +m[2]); if (iso(d) < today()) d = new Date(y + 1, m[1] - 1, +m[2]);
  return iso(d);
}

/* ---------- state ---------- */
let S;
const DEFAULT_SETTINGS = () => ({
  agent: 'Your Name', brokerage: 'Your Brokerage', phone: '', theme: 'light',
  soi: { target: 201, yieldPct: 6.6, price: 300000, commPct: 2.5, cadence: { '1st': 30, '2nd': 60, '3rd+': 90 } },
  /* Manual relationship touches by tier, in days between touches (from the Sphere 250+ playbook) */
  rhythm: { '1st': { call: 30, video: 30, popby: 91, social: 7, f2f: 91 }, '2nd': { call: 91, video: 91, popby: 365, social: 14 }, '3rd+': { social: 30 } },
  touchGoal: 250, rhythmStart: '',
  exp: { perMonth: 40, contactPct: 45, apptPct: 12, listPct: 50, soldPct: 75, price: 300000, commPct: 2.5 },
  goal: { gci: 200000, inspFee: 425, inspPerMonth: 6 },
  home: { label: 'Office', lat: 42.3087, lng: -83.4822 }
});
function save() { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch (e) { toast('Could not save: browser storage is full or blocked'); } }
function load() {
  let raw = null; try { raw = localStorage.getItem(KEY); if (!raw) for (const k of OLD_KEYS) { const o = localStorage.getItem(k); if (o) { raw = o; localStorage.setItem(KEY, o); break; } } } catch (e) {}
  if (raw) { try { S = JSON.parse(raw); } catch (e) { S = null; } }
  if (!S || !S.v) { S = sampleData(); save(); }
  S.settings = deepMerge(DEFAULT_SETTINGS(), S.settings || {});
  for (const k of ['contacts', 'expireds', 'deals', 'plans', 'enroll', 'acts', 'events']) S[k] = S[k] || [];
  if (!S.settings.rhythmStart) { S.settings.rhythmStart = today(); save(); }
  if (fixContactPhones()) save();
}
function deepMerge(a, b) { for (const k in b) { if (b[k] && typeof b[k] === 'object' && !Array.isArray(b[k]) && a[k] && typeof a[k] === 'object') a[k] = deepMerge(a[k], b[k]); else a[k] = b[k]; } return a; }

/* ---------- lookups ---------- */
const byId = (list, id) => S[list].find(x => x.id === id);
const fullName = c => [c.first, c.last].filter(Boolean).join(' ').trim() || '(no name)';
const target = (type, id) => type === 'contact' ? byId('contacts', id) : type === 'expired' ? byId('expireds', id) : type === 'deal' ? byId('deals', id) : null;
const targetName = (type, id) => { const t = target(type, id); if (!t) return '(removed)'; return type === 'contact' ? fullName(t) : type === 'expired' ? (t.address || '(no address)') : t.name; };

/* ---------- activity ---------- */
const ACT_KINDS = { call: 'Call', text: 'Text', email: 'Email', video: 'Personal video', handnote: 'Handwritten note', popby: 'Pop-by', mailer: 'Mailer', doorknock: 'Door knock', social: 'Social engagement', meeting: 'Coffee or meeting', f2f: 'Face-to-face', event: 'Event', referral: 'Referral received', review: 'Review received', handraise: 'Hand-raise', note: 'Note' };
const OUTCOMES = { conv: 'Talked', noans: 'No answer', vm: 'Left voicemail', appt: 'Appointment set', sent: 'Sent', bad: 'Bad number', dnc: 'Do not contact', attended: 'Attended', seller: 'Seller', buyer: 'Buyer', investor: 'Investor' };
const NOT_TOUCH = new Set(['note', 'referral', 'review', 'handraise']);
function logAct(type, id, kind, outcome, note) {
  const a = { id: uid(), at: today(), ts: Date.now(), type, tid: id, kind, outcome: outcome || '', note: note || '' };
  S.acts.unshift(a);
  const t = target(type, id);
  if (t && !NOT_TOUCH.has(kind)) t.lastTouch = today();
  bumpRhythm();
  if (type === 'expired' && t) {
    t.attempts = (t.attempts || 0) + (['call', 'text', 'doorknock', 'email', 'mailer'].includes(kind) ? 1 : 0);
    if (t.status === 'new') t.status = 'working';
    if (outcome === 'conv' && ['new', 'working'].includes(t.status)) t.status = 'talked';
    if (outcome === 'appt') { t.status = 'appt'; ensureDealFromExpired(t); }
    if (outcome === 'dnc') t.status = 'dead';
  }
  if (type === 'contact' && t && outcome === 'dnc') t.dnc = true;
  /* A real conversation is a sign of life */
  if (type === 'contact' && t && t.paused && ['conv', 'appt', 'attended', 'seller', 'buyer', 'investor'].includes(outcome)) wakeContact(t, 'You talked with them');
  save(); return a;
}

/* ---------- SOI math: 201 people -> $100K ---------- */
const TIERS = ['1st', '2nd', '3rd+'];
const tierCls = t => t === '1st' ? 't1' : t === '2nd' ? 't2' : t === '3rd+' ? 't3' : 't0';
const isPartner = c => /referral partner|vendor partner/i.test(c.tags || '');
function soiGCI(size, s = S.settings.soi) { return size * (s.yieldPct / 100) * s.price * (s.commPct / 100); }
function soiPeopleFor(gci, s = S.settings.soi) { const per = (s.yieldPct / 100) * s.price * (s.commPct / 100); return per ? Math.ceil(gci / per) : 0; }
/* The SOI that counts: tiered people who are not referral partners and not do-not-contact */
const activeSOI = () => S.contacts.filter(c => TIERS.includes(c.tier) && !c.dnc && !isPartner(c));
/* The people who count toward the sphere-size goal (201+): 1st tier (Tier A) only. 2nd and 3rd+ stay on their rhythm but don't count. */
const goalSOI = () => activeSOI().filter(c => c.tier === '1st');
/* ---------- relationship rhythm: which touches each tier gets, and when each is due ---------- */
const BUCKETS = {
  call: { label: 'Call', kinds: ['call'], skip: ['noans', 'bad'] },
  video: { label: 'Personal video or note', kinds: ['video', 'handnote'] },
  popby: { label: 'Pop-by', kinds: ['popby'] },
  social: { label: 'Social engagement', kinds: ['social'] },
  f2f: { label: 'Face-to-face', kinds: ['meeting', 'f2f', 'event'], skip: ['noans'] }
};
const KIND_BUCKET = {}; for (const [b, v] of Object.entries(BUCKETS)) v.kinds.forEach(k => KIND_BUCKET[k] = b);
let rhythmRev = 0, rhythmCache = null, rhythmCacheRev = -1;
function bumpRhythm() { rhythmRev++; }
/* last date of each touch type per contact, built once per change */
function lastTouches() {
  if (rhythmCache && rhythmCacheRev === rhythmRev && rhythmCache.n === S.acts.length) return rhythmCache.map;
  const map = new Map();
  for (const a of S.acts) {
    if (a.type !== 'contact') continue; const b = KIND_BUCKET[a.kind]; if (!b) continue;
    if (BUCKETS[b].skip && BUCKETS[b].skip.includes(a.outcome)) continue;
    let m = map.get(a.tid); if (!m) { m = {}; map.set(a.tid, m); }
    if (!m[b] || a.at > m[b]) m[b] = a.at;
  }
  rhythmCache = { map, n: S.acts.length }; rhythmCacheRev = rhythmRev; return map;
}
const hashStr = s => { let h = 0; for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0; return Math.abs(h); };
function rhythmFor(c) { return c.paused ? {} : (S.settings.rhythm[c.tier] || {}); } /* paused: no check-ins are due */
function cadenceFor(c) { const r = rhythmFor(c); return Math.min(...Object.values(r), 365); }
/* When a touch type has never happened, spread first touches across one interval so nobody starts buried */
function bucketDue(c, b) {
  const iv = rhythmFor(c)[b]; if (!iv) return null;
  const last = (lastTouches().get(c.id) || {})[b];
  return last ? addDays(last, iv) : addDays(S.settings.rhythmStart || today(), hashStr(c.id + b) % iv);
}
/* Touch types that decide whether a relationship is "on rhythm" (social is a daily batch habit, so it only counts where it's the only touch) */
function healthBuckets(c) { const r = Object.keys(rhythmFor(c)); return r.length > 1 ? r.filter(b => b !== 'social') : r; }
function dueList(c) { return Object.keys(rhythmFor(c)).map(b => ({ b, due: bucketDue(c, b) })).sort((x, y) => x.due.localeCompare(y.due)); }
function nextDue(c) { const hb = healthBuckets(c); const l = dueList(c).filter(x => hb.includes(x.b)); return l[0] || null; }
function dueDate(c) { const n = nextDue(c); return n ? n.due : today(); }
function overdueDays(c) { return daysBetween(dueDate(c), today()); }
function sphereHealth() {
  const list = activeSOI().filter(c => !c.paused); if (!list.length) return { pct: 0, ok: 0, n: 0 };
  const ok = list.filter(c => overdueDays(c) <= 0).length; return { pct: Math.round(ok / list.length * 100), ok, n: list.length };
}
/* Touches in the last 12 months, from history only: ones you logged here, and ones Lofty reported through your linked account */
function touchesThisYear(c) {
  const from = addDays(today(), -365);
  const acts = S.acts.filter(a => a.type === 'contact' && a.tid === c.id && a.at > from && !NOT_TOUCH.has(a.kind));
  const lofty = acts.filter(a => a.src === 'lofty').length;
  return { mine: acts.length - lofty, lofty, total: acts.length };
}
/* Manual touches a year each tier is planned to get */
function plannedManual(t) { return Object.values(S.settings.rhythm[t] || {}).reduce((a, d) => a + 365 / d, 0); }

/* ---------- hand-raises: Porchside finds them, Lofty runs the sales path ---------- */
const PATHS = { seller: 'Seller', buyer: 'Buyer', investor: 'Investor' };
const TIMELINES = { '0-3': '0–3 months', '3-6': '3–6 months', '6-12': '6–12 months', '12+': '12+ months or just curious' };
const ROUTE = {
  seller: { '0-3': ['Seller-Ready', 'S3 Pre-Listing Countdown'], '3-6': ['Seller-Planning', 'S2 Seller Runway'], '6-12': ['Seller-Planning', 'S2 Seller Runway'], '12+': ['Seller-Curious', 'S1 Equity Insider'] },
  buyer: { '0-3': ['Buyer-Active', 'B3 Offer-Ready Sprint'], '3-6': ['Buyer-Preparing', 'B2 Search Concierge'], '6-12': ['Buyer-Dreamer', 'B1 First-Home Roadmap'], '12+': ['Buyer-Dreamer', 'B1 First-Home Roadmap'] }
};
const NEXT_MOVE = { '0-3': 'Call them today and aim to book within 7 days', '3-6': 'Call within 48 hours and offer a consult', '6-12': 'Lofty sets a monthly call task', '12+': 'Lofty nurtures them; no calls until they engage' };
function routeFor(path, timeline, units) {
  if (path === 'investor') return +units > 0 ? ['Investor-Seasoned', 'I3 Buy Box Deal Flow'] : ['Investor-Aspiring', 'I1 Investor Academy'];
  return (ROUTE[path] || {})[timeline] || ['', ''];
}
function handRaise(c, paths, timeline, units, note) {
  c.paths = paths; c.path = paths[0]; c.timeline = timeline; c.units = +units || 0;
  c.stages = paths.map(p => routeFor(p, timeline, units)[0]); c.stage = c.stages[0];
  c.handoff = 'pending'; c.handoffAt = today();
  logAct('contact', c.id, 'handraise', paths[0], [paths.map(p => PATHS[p]).join(' + '), TIMELINES[timeline], note].filter(Boolean).join(' · '));
  save();
}
function loftyTags(c) {
  const t = [];
  /* No SOI or Tier tags: in Lofty those start the SOI mail plans. Add them by hand in Lofty once someone is warmed up. */
  if (c.homeowner === true) t.push('Homeowner'); if (c.homeowner === false) t.push('Renter');
  if (c.pastClient) t.push('Past Client'); if (isPartner(c)) t.push('Vendor Partner');
  (c.paths || (c.path ? [c.path] : [])).forEach(p => t.push('Path-' + PATHS[p]));
  (c.stages || (c.stage ? [c.stage] : [])).forEach(s => s && t.push(s));
  if (c.timeline) t.push('Timeline-' + c.timeline);
  if (c.dnc || c.paused) t.push('Nurture-Paused');
  return [...new Set(t.map(x => LOFTY_TAG_CASE[x] || x))];
}
/* Lofty already has these tags with a lowercase second word; send them exactly as Lofty spells them so the Smart Plan triggers match */
const LOFTY_TAG_CASE = { 'Buyer-Preparing': 'Buyer-preparing', 'Investor-Seasoned': 'Investor-seasoned', 'Investor-Aspiring': 'Investor-aspiring', 'Nurture-Paused': 'nurture-paused' };
/* Next home anniversary / tail-end helpers */
function nextAnniversary(d) { if (!d || d.startsWith('--')) return null; return nextBirthday(d); }
function yearsOwned(c) { const d = parseD(c.purchaseDate); return d ? Math.floor((new Date() - d) / (365.25 * 864e5)) : null; }

/* ---------- Expired math ---------- */
const EXP_STATUS = { new: 'New', working: 'Working', talked: 'Talked', appt: 'Appt set', listed: 'Listed', relisted: 'Relisted w/ other', dead: 'Dead' };
function expScore(e) {
  let s = 0; const d = e.expDate ? daysBetween(e.expDate, today()) : 99;
  s += d <= 1 ? 40 : d <= 3 ? 34 : d <= 7 ? 26 : d <= 14 ? 18 : d <= 30 ? 10 : 4;
  if (e.phone) s += 20; if (e.email) s += 5;
  const dom = +e.dom || 0; s += dom >= 120 ? 12 : dom >= 60 ? 8 : 4;
  const p = +e.price || 0, target = S.settings.exp.price; if (p && target) s += Math.abs(p - target) / target < .35 ? 10 : 5;
  if ((e.attempts || 0) === 0) s += 8; if (e.status === 'talked') s += 5; if (['dead', 'listed', 'relisted'].includes(e.status)) s = 0;
  return clamp(Math.round(s), 0, 99);
}
const scoreCls = n => n >= 65 ? 'hot' : n >= 40 ? 'warm' : 'cold';
function expFunnel(s = S.settings.exp) {
  const leads = s.perMonth * 12, convs = leads * s.contactPct / 100, appts = convs * s.apptPct / 100, listings = appts * s.listPct / 100, sold = listings * s.soldPct / 100;
  return { leads, convs, appts, listings, sold, gci: sold * s.price * s.commPct / 100 };
}

/* ---------- deals ---------- */
const DEAL_TYPES = { listing: 'Listing', buyer: 'Buyer' };
const STAGES = {
  listing: ['Appointment', 'Signed', 'Photography', 'Staging', 'Coming soon', 'Active', 'Under contract', 'Inspection', 'Mortgage contingency', 'Clear to close', 'Closed'],
  buyer: ['Consult', 'Signed', 'Showing', 'Under contract', 'Inspection', 'Mortgage contingency', 'Clear to close', 'Closed']
};
/* From an accepted purchase agreement up to closing: these count as pending GCI */
const PENDING_STAGES = ['Under contract', 'Inspection', 'Mortgage contingency', 'Clear to close'];
const isPending = d => PENDING_STAGES.includes(d.stage);
const PREP_STAGES = ['Signed', 'Photography', 'Staging', 'Coming soon', 'Active'];
/* Each Porchside stage and the Lofty transaction stage it matches (Lofty's list is fixed and can't be edited) */
const LOFTY_STAGE = { Consult: 'Buyer Consultation', Showing: 'Showing', Appointment: 'Appt Set', Signed: 'Signed', Photography: 'Pre-Contract', Staging: 'Pre-Contract', 'Coming soon': 'Pre-Contract', Active: 'Active', 'Under contract': 'Under Contract', Inspection: 'Pending Inspection', 'Mortgage contingency': 'Loan Commitment', 'Clear to close': 'Closing Scheduled', Closed: 'Closed', Lost: 'Cancelled' };
const isClosed = d => d.stage === 'Closed' || d.stage === 'Paid';
function dealGCI(d) { return d.type === 'inspection' ? (+d.fee || S.settings.goal.inspFee) : (+d.price || 0) * (+d.commPct || 2.5) / 100; }
function ensureDealFromExpired(e) {
  if (S.deals.some(d => d.srcType === 'expired' && d.srcId === e.id)) return;
  S.deals.push({ id: uid(), type: 'listing', name: (e.owner || 'Owner') + ' · ' + (e.address || ''), stage: 'Appointment', price: e.price || 0, commPct: S.settings.exp.commPct, srcType: 'expired', srcId: e.id, source: 'Expired', created: today(), updated: today(), closeDate: '' });
}

/* ---------- plans (outreach sequences) ---------- */
const STEP_KINDS = { call: 'Call', text: 'Text', email: 'Email', mailer: 'Mailer', popby: 'Pop-by', doorknock: 'Door knock', social: 'Social touch', task: 'Task' };
function mergeText(t, type, id) {
  const x = target(type, id) || {}; const me = S.settings;
  const first = type === 'contact' ? (x.first || 'there') : (String(x.owner || '').split(/[ ,&]/)[0] || 'there');
  const city = (String(x.address || '').match(/,\s*([^,]+),\s*[A-Z]{2}\b/) || [])[1] || x.city || 'town';
  return fromLofty(t).replace(/\{agentfirst\}/g, String(me.agent || '').split(' ')[0]).replace(/\{city\}/g, city).replace(/\{street\}/g, String(x.address || 'your street').split(',')[0]).replace(/\{first\}/g, first).replace(/\{address\}/g, x.address || 'your home').replace(/\{agent\}/g, me.agent).replace(/\{brokerage\}/g, me.brokerage).replace(/\{price\}/g, x.price ? fmt$(x.price) : 'your price').replace(/\{dom\}/g, x.dom || 'a number of');
}
/* Steps due today or overdue for active enrollments */
function dueSteps() {
  const out = [];
  for (const en of S.enroll) {
    if (en.status !== 'active') continue;
    const p = byId('plans', en.planId); if (!p) continue; const t = target(en.type, en.tid); if (!t || t.paused) continue;
    const i = en.next || 0; const st = p.steps[i]; if (!st) { en.status = 'done'; continue; }
    const due = addDays(en.start, st.day);
    if (due <= today()) out.push({ en, plan: p, step: st, due, late: daysBetween(due, today()) });
  }
  return out;
}
function completeStep(en, outcome) {
  const p = byId('plans', en.planId); const st = p.steps[en.next || 0];
  if (st && st.kind !== 'task') logAct(en.type, en.tid, st.kind, outcome || (['call', 'doorknock'].includes(st.kind) ? 'noans' : 'sent'), 'Plan: ' + p.name + ' · ' + st.title);
  en.next = (en.next || 0) + 1; if (en.next >= p.steps.length) { en.status = 'done'; if (p.repeat) { en.start = today(); en.next = 0; en.status = 'active'; en.cycles = (en.cycles || 0) + 1; } }
  save();
}
function enroll(planId, type, ids) {
  let n = 0;
  for (const id of ids) {
    if (S.enroll.some(e => e.planId === planId && e.tid === id && e.status === 'active')) continue;
    S.enroll.push({ id: uid(), planId, type, tid: id, start: today(), next: 0, status: 'active' }); n++;
  }
  save(); return n;
}

/* ---------- CSV ---------- */
function parseCSV(text) {
  const rows = []; let row = [], f = '', q = false; text = String(text).replace(/^\uFEFF/, '');
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) { if (c === '"') { if (text[i + 1] === '"') { f += '"'; i++; } else q = false; } else f += c; }
    else if (c === '"') q = true; else if (c === ',' || c === '\t') { row.push(f); f = ''; }
    else if (c === '\n' || c === '\r') { if (c === '\r' && text[i + 1] === '\n') i++; row.push(f); rows.push(row); row = []; f = ''; }
    else f += c;
  }
  if (f !== '' || row.length) { row.push(f); rows.push(row); }
  return rows.filter(r => r.some(x => String(x).trim() !== ''));
}
function toCSV(rows) { return rows.map(r => r.map(v => { v = String(v ?? ''); return /[",\n]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v; }).join(',')).join('\n'); }
function download(name, text, type = 'text/csv') { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([text], { type })); a.download = name; document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 500); }
const normPhone = p => { const d = String(p || '').replace(/\D/g, ''); const t = d.length === 11 && d[0] === '1' ? d.slice(1) : d; return t.length === 10 ? '(' + t.slice(0, 3) + ') ' + t.slice(3, 6) + '-' + t.slice(6) : String(p || '').trim(); };
/* Several numbers typed or imported into one phone field ("313-555-1212 / 734 555 9876") come apart into separate numbers */
const PHONE_RE = /(?:\+?1[\s.\-]*)?\(?\d{3}\)?[\s.\-]*\d{3}[\s.\-]*\d{4}(?:\s*(?:x|ext\.?|extension)\s*\d{1,6})?/gi;
const phoneKey = p => String(p || '').replace(/\D/g, '').slice(-10) || String(p || '').trim().toLowerCase();
function splitPhones(v) {
  const s = String(v ?? '').trim(); if (!s) return [];
  const hits = s.match(PHONE_RE); if (!hits) return [s];
  const out = [], seen = new Set(); for (const h of hits) { const n = normPhone(h.trim()); const k = phoneKey(n); if (!seen.has(k)) { seen.add(k); out.push(n); } }
  return out;
}
/* Every number on a contact: the main one first, then the others */
function allPhones(c) {
  const out = [], seen = new Set(); if (!c) return out;
  for (const p of [c.phone, ...(Array.isArray(c.phones) ? c.phones : []), c.phone2]) { if (!p || !String(p).trim()) continue; const k = phoneKey(p); if (!seen.has(k)) { seen.add(k); out.push(String(p).trim()); } }
  return out;
}
/* Put a list of numbers on a contact: the first is the main phone, the rest go to phones */
function setPhones(c, list) {
  const out = [], seen = new Set(); for (const p of list.flatMap(splitPhones)) { const k = phoneKey(p); if (!seen.has(k)) { seen.add(k); out.push(p); } }
  c.phone = out[0] || ''; if (out.length > 1) c.phones = out.slice(1); else delete c.phones; delete c.phone2;
}
/* Contacts and expired-listing owners with several numbers stuck in one field (or an old Alt phone) get them split, once. Returns how many changed. */
function fixContactPhones() {
  let n = 0; if (!S) return 0;
  for (const c of [...(S.contacts || []), ...(S.expireds || [])]) {
    const jammed = splitPhones(c.phone).length > 1 || (c.phone2 && String(c.phone2).trim()) || (Array.isArray(c.phones) && c.phones.some(p => splitPhones(p).length > 1 || !String(p || '').trim()));
    if (!jammed) { if ('phone2' in c && !String(c.phone2 || '').trim()) delete c.phone2; continue; }
    const before = JSON.stringify([c.phone, c.phones]); setPhones(c, allPhones(c)); if (JSON.stringify([c.phone, c.phones]) !== before) n++;
  }
  return n;
}
const telHref = p => 'tel:' + String(p || '').replace(/[^\d+]/g, '');
const smsHref = (p, body) => 'sms:' + String(p || '').replace(/[^\d+]/g, '') + (body ? '?&body=' + encodeURIComponent(body) : '');
const normAddr = a => String(a || '').toLowerCase().replace(/[^a-z0-9]/g, '');

/* ---------- sample data (all invented) ---------- */
function rng(seed) { return () => { seed = (seed * 1664525 + 1013904223) % 4294967296; return seed / 4294967296; }; }
function sampleData() {
  const r = rng(20271), pick = a => a[Math.floor(r() * a.length)], int = (a, b) => a + Math.floor(r() * (b - a + 1));
  const F = ['Avery', 'Jordan', 'Taylor', 'Morgan', 'Riley', 'Casey', 'Drew', 'Jamie', 'Quinn', 'Reese', 'Parker', 'Rowan', 'Skyler', 'Emerson', 'Hayden', 'Kendall', 'Logan', 'Peyton', 'Sawyer', 'Blake', 'Cameron', 'Dakota', 'Elliot', 'Finley', 'Harper', 'Jesse', 'Kai', 'Lane', 'Marley', 'Noel', 'Oakley', 'Phoenix', 'Remy', 'Sage', 'Tatum', 'Wren'];
  const L = ['Abbott', 'Brennan', 'Castillo', 'Dunmore', 'Ellison', 'Fairbanks', 'Galloway', 'Hollis', 'Ivers', 'Jessup', 'Kowalczyk', 'Larkin', 'Mercer', 'Novak', 'Ortega', 'Pruitt', 'Quayle', 'Rourke', 'Saltzman', 'Thibodeaux', 'Underhill', 'Vasquez', 'Whitlock', 'Yarbrough', 'Zielinski', 'Ashby', 'Bramwell', 'Corrigan', 'Delacroix', 'Eastwood'];
  const ST = ['Maple Ridge Dr', 'Cherry Hill Rd', 'Ford Rd', 'Sheldon Rd', 'Haggerty Rd', 'Lilley Rd', 'Beck Rd', 'Warren Rd', 'Joy Rd', 'Ann Arbor Trl', 'Hines Dr', 'Main St', 'Penniman Ave', 'Six Mile Rd', 'Newburgh Rd', 'Farmington Rd', 'Wayne Rd', 'Palmer Rd', 'Cranbrook Ct', 'Willow Creek Ln', 'Briarwood Dr', 'Saddlebrook Ct'];
  const TOWNS = [['Canton', 42.3087, -83.4822, '48187'], ['Plymouth', 42.3714, -83.4702, '48170'], ['Westland', 42.3242, -83.4002, '48185'], ['Livonia', 42.3684, -83.3527, '48154'], ['Northville', 42.4311, -83.4833, '48167'], ['Belleville', 42.2048, -83.4852, '48111']];
  const t0 = today(); const contacts = [];
  const sources = ['Sphere list', 'Facebook', 'Facebook', 'Instagram', 'Past client', 'Referral'];
  for (let i = 0; i < 140; i++) {
    const tier = i < 14 ? '1st' : i < 58 ? '2nd' : '3rd+';
    const town = pick(TOWNS); const first = pick(F), last = pick(L);
    const hasAddr = r() < .7;
    const bm = int(1, 12), bd = int(1, 28);
    const c = {
      id: uid(), first, last, tier, source: pick(sources), phone: r() < .8 ? normPhone('734' + int(2000000, 9999999)) : '', email: r() < .6 ? (first + '.' + last).toLowerCase() + '@example.com' : '',
      address: hasAddr ? int(100, 49999) + ' ' + pick(ST) + ', ' + town[0] + ', MI ' + town[3] : '', lat: hasAddr ? town[1] + (r() - .5) * .05 : null, lng: hasAddr ? town[2] + (r() - .5) * .06 : null,
      birthday: r() < .75 ? (r() < .3 ? int(1965, 2002) + '-' : '--') + pad2(bm) + '-' + pad2(bd) : '',
      lastTouch: r() < .85 ? addDays(t0, -int(1, tier === '1st' ? 45 : tier === '2nd' ? 90 : 200)) : '',
      homeowner: r() < .55, tags: i % 23 === 7 ? 'Referral Partner' : '', fb: '', ig: '', notes: '', segment: tier === '1st' ? pick(['Friends/Family', 'Past Client', 'SOI']) : 'SOI', created: addDays(t0, -int(30, 400))
    };
    contacts.push(c);
  }
  const owners = ['Robert & Linda', 'Michael', 'Susan', 'David & Karen', 'James', 'Patricia', 'Thomas & Mary', 'Richard', 'Barbara', 'Daniel & Lisa', 'Joseph', 'Nancy', 'Mark & Sandra', 'Steven', 'Donna'];
  const agents = ['Brookside Realty', 'Northpoint Homes', 'Keyline Properties', 'Harbor & Main Realty', 'Summit Real Estate Group', 'Lakeshore Partners'];
  const expireds = []; const stat = ['new', 'new', 'new', 'working', 'working', 'talked', 'appt', 'dead', 'relisted'];
  for (let i = 0; i < 34; i++) {
    const town = pick(TOWNS); const price = int(17, 65) * 10000 + int(0, 9) * 1000;
    const status = i < 9 ? 'new' : pick(stat);
    expireds.push({
      id: uid(), address: int(100, 49999) + ' ' + pick(ST), city: town[0], zip: town[3], mls: '2024' + int(10000, 99999), owner: pick(owners) + ' ' + pick(L),
      phone: r() < .62 ? normPhone('734' + int(2000000, 9999999)) : '', phone2: r() < .25 ? normPhone('313' + int(2000000, 9999999)) : '', email: r() < .2 ? 'owner' + i + '@example.com' : '',
      price, dom: int(21, 260), expDate: addDays(t0, -int(0, i < 9 ? 3 : 45)), beds: int(2, 5), baths: int(1, 4), sqft: int(950, 3400), listAgent: pick(agents),
      lat: town[1] + (r() - .5) * .05, lng: town[2] + (r() - .5) * .06, status, attempts: status === 'new' ? 0 : int(1, 7), lastTouch: status === 'new' ? '' : addDays(t0, -int(0, 10)), notes: '', created: t0
    });
  }
  const deals = [
    { type: 'listing', name: 'Larkin · 4410 Beck Rd', stage: 'Active', price: 389000, commPct: 2.5, source: 'Expired' },
    { type: 'listing', name: 'Mercer · 1182 Penniman Ave', stage: 'Signed', price: 274900, commPct: 2.5, source: 'SOI' },
    { type: 'listing', name: 'Hollis · 27760 Joy Rd', stage: 'Appointment', price: 315000, commPct: 2.5, source: 'Expired' },
    { type: 'buyer', name: 'Novak family', stage: 'Showing', price: 340000, commPct: 2.5, source: 'SOI' },
    { type: 'buyer', name: 'Ortega · first home', stage: 'Under contract', price: 229000, commPct: 2.5, source: 'Instagram' },
    { type: 'listing', name: 'Ellison · 9021 Haggerty Rd', stage: 'Closed', price: 412000, commPct: 2.5, source: 'SOI', closeDate: addDays(t0, -40) }
  ].map(d => ({ id: uid(), created: addDays(t0, -int(5, 60)), updated: addDays(t0, -int(0, 14)), closeDate: '', ...d }));
  const plans = [
    { name: 'Expired: 14-day blitz', audience: 'expired', repeat: false, steps: [
      { day: 0, kind: 'call', title: 'Call the day it expires', body: 'Hi {first}, this is {agent} with {brokerage}. I saw {address} came off the market today. Are you still thinking about selling, or have you decided to stay put?' },
      { day: 0, kind: 'text', title: 'Text if no answer', body: 'Hi {first}, {agent} here, local agent. Saw {address} came off the market. I have a few ideas on why it didn\'t sell in {dom} days. Open to a 10 minute chat?' },
      { day: 1, kind: 'doorknock', title: 'Door knock with a market sheet', body: 'Bring a 1-page sheet: comparable solds in the last 90 days, and your 3-point plan.' },
      { day: 2, kind: 'call', title: 'Second call, different time of day', body: 'Try early evening. Lead with a question: "What do you think got in the way of selling?"' },
      { day: 3, kind: 'mailer', title: 'Mail the "why it didn\'t sell" letter', body: 'Dear {first},\n\nYour home at {address} was on the market for {dom} days. Most homes that don\'t sell have one of three problems: price, presentation or exposure. I\'d like to show you which one it was, at no cost.\n\n{agent}, {brokerage}' },
      { day: 5, kind: 'call', title: 'Third call', body: 'Short and helpful: "I pulled the solds near you this week. Want me to drop them off?"' },
      { day: 7, kind: 'email', title: 'Email the pricing breakdown', body: 'Subject: What homes near {address} actually sold for\n\nHi {first}, here are the last 5 sales near you and what they had in common...' },
      { day: 10, kind: 'call', title: 'Fourth call', body: 'Ask for the appointment: "Do you have 20 minutes Thursday or Saturday?"' },
      { day: 14, kind: 'text', title: 'Final check-in, then move to monthly nurture', body: 'Hi {first}, last note from me for now. If you decide to try again in the spring, I\'d love to help. {agent}' }
    ] },
    { name: 'New contact: welcome to my sphere', audience: 'contact', repeat: false, steps: [
      { day: 0, kind: 'text', title: 'Say hi and let them know what you do', body: 'Hey {first}! Adding you to my contacts. I help people buy and sell homes around here, so if real estate ever comes up, I\'m your person.' },
      { day: 3, kind: 'call', title: 'Ask the 3 questions', body: 'Confirm address, birthday, and whether they own or rent.' },
      { day: 10, kind: 'mailer', title: 'Handwritten note', body: 'Great catching up, {first}. Here if you ever need anything.' }
    ] }
  ].map(p => ({ id: uid(), ...p, steps: p.steps.map(s => ({ id: uid(), ...s })) }));
  const s = { v: 1, contacts, expireds, deals, plans, enroll: [], acts: [], events: [], settings: DEFAULT_SETTINGS(), sample: true };
  s.settings.rhythmStart = addDays(t0, -60);
  // a few enrollments and a few months of touches so the dashboards have something to show
  const blitz = plans[0];
  expireds.filter(e => ['new', 'working'].includes(e.status)).slice(0, 12).forEach((e, i) => s.enroll.push({ id: uid(), planId: blitz.id, type: 'expired', tid: e.id, start: addDays(t0, -int(0, 6)), next: i % 3, status: 'active' }));
  contacts.forEach((c, i) => {
    c.lofty = true;
    if (c.homeowner) c.purchaseDate = addDays(t0, -int(300, 5800));
    if (i % 17 === 3) { c.pastClient = true; c.closeDate = addDays(t0, -int(120, 900)); }
    if (i % 31 === 5) c.engaged = addDays(t0, -int(0, 5));
  });
  const pc = contacts.find(c => c.tier === '2nd' && c.pastClient) || contacts[20]; pc.pastClient = true; pc.tailEnd = addDays(t0, 4); pc.tags = 'PAC-Redfin';
  const rhythmTouch = { '1st': ['call', 'call', 'video', 'handnote', 'social', 'social', 'social', 'popby', 'meeting'], '2nd': ['call', 'video', 'social', 'social', 'text'], '3rd+': ['social', 'social', 'email'] };
  for (let d = 0; d < 75; d++) {
    const n = int(3, 12);
    for (let k = 0; k < n; k++) {
      const isExp = d < 30 && r() < .45; const t = isExp ? pick(expireds) : pick(contacts);
      const kind = isExp ? pick(['call', 'call', 'call', 'text', 'doorknock']) : pick(rhythmTouch[t.tier] || ['text']);
      s.acts.push({ id: uid(), at: addDays(t0, -d), ts: Date.now() - d * 864e5 - k * 6e4, type: isExp ? 'expired' : 'contact', tid: t.id, kind, outcome: kind === 'call' ? pick(['noans', 'vm', 'conv', 'conv', 'conv', 'appt']) : kind === 'meeting' ? 'conv' : 'sent', note: '' });
      if (!isExp && (!t.lastTouch || t.lastTouch < addDays(t0, -d))) t.lastTouch = addDays(t0, -d);
    }
  }
  // a couple of hand-raises waiting to go to Lofty, and some referrals
  const hr = contacts.filter(c => c.tier === '1st' && c.homeowner).slice(0, 2);
  if (hr[0]) { hr[0].paths = ['seller']; hr[0].path = 'seller'; hr[0].timeline = '3-6'; hr[0].stages = ['Seller-Planning']; hr[0].stage = 'Seller-Planning'; hr[0].handoff = 'pending'; hr[0].handoffAt = addDays(t0, -1); s.acts.push({ id: uid(), at: addDays(t0, -1), ts: Date.now() - 864e5, type: 'contact', tid: hr[0].id, kind: 'handraise', outcome: 'seller', note: 'Seller · 3–6 months · Kids moving out, thinking about downsizing in spring' }); }
  const by = contacts.find(c => c.tier === '2nd' && c.homeowner === false); if (by) { by.paths = ['buyer']; by.path = 'buyer'; by.timeline = '6-12'; by.stages = ['Buyer-Dreamer']; by.stage = 'Buyer-Dreamer'; by.handoff = 'done'; by.handoffAt = addDays(t0, -12); s.acts.push({ id: uid(), at: addDays(t0, -12), ts: Date.now() - 12 * 864e5, type: 'contact', tid: by.id, kind: 'handraise', outcome: 'buyer', note: 'Buyer · 6–12 months' }); }
  contacts.filter(c => c.tier === '1st').slice(3, 6).forEach((c, i) => s.acts.push({ id: uid(), at: addDays(t0, -int(2, 50)), ts: Date.now() - (i + 3) * 864e5, type: 'contact', tid: c.id, kind: 'referral', outcome: '', note: 'Sent a friend who is relocating' }));
  const e1 = { id: uid(), name: 'Winter coat & food drive', date: addDays(t0, 16), kind: 'Winter charity drive', invited: contacts.filter(c => c.tier !== '3rd+').map(c => c.id), rsvp: contacts.filter(c => c.tier === '1st').slice(0, 6).map(c => c.id), attended: [] };
  const e0 = { id: uid(), name: 'Fall client party', date: addDays(t0, -48), kind: 'Fall client party', invited: contacts.filter(c => c.tier !== '3rd+').map(c => c.id), rsvp: [], attended: contacts.filter(c => c.tier === '1st').slice(0, 9).map(c => c.id) };
  e0.attended.forEach(id => s.acts.push({ id: uid(), at: e0.date, ts: Date.now() - 48 * 864e5, type: 'contact', tid: id, kind: 'event', outcome: 'attended', note: e0.name }));
  s.events.push(e1, e0);
  s.acts.sort((a, b) => b.ts - a.ts);
  return s;
}
