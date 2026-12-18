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
  for (const k of ['contacts', 'expireds', 'deals', 'plans', 'enroll', 'acts']) S[k] = S[k] || [];
}
function deepMerge(a, b) { for (const k in b) { if (b[k] && typeof b[k] === 'object' && !Array.isArray(b[k]) && a[k] && typeof a[k] === 'object') a[k] = deepMerge(a[k], b[k]); else a[k] = b[k]; } return a; }

/* ---------- lookups ---------- */
const byId = (list, id) => S[list].find(x => x.id === id);
const fullName = c => [c.first, c.last].filter(Boolean).join(' ').trim() || '(no name)';
const target = (type, id) => type === 'contact' ? byId('contacts', id) : type === 'expired' ? byId('expireds', id) : type === 'deal' ? byId('deals', id) : null;
const targetName = (type, id) => { const t = target(type, id); if (!t) return '(removed)'; return type === 'contact' ? fullName(t) : type === 'expired' ? (t.address || '(no address)') : t.name; };

/* ---------- activity ---------- */
const ACT_KINDS = { call: 'Call', text: 'Text', email: 'Email', popby: 'Pop-by', mailer: 'Mailer', doorknock: 'Door knock', social: 'Social touch', meeting: 'Meeting', note: 'Note' };
const OUTCOMES = { conv: 'Talked', noans: 'No answer', vm: 'Left voicemail', appt: 'Appointment set', sent: 'Sent', bad: 'Bad number', dnc: 'Do not contact' };
function logAct(type, id, kind, outcome, note) {
  const a = { id: uid(), at: today(), ts: Date.now(), type, tid: id, kind, outcome: outcome || '', note: note || '' };
  S.acts.unshift(a);
  const t = target(type, id);
  if (t && kind !== 'note') t.lastTouch = today();
  if (type === 'expired' && t) {
    t.attempts = (t.attempts || 0) + (['call', 'text', 'doorknock', 'email', 'mailer'].includes(kind) ? 1 : 0);
    if (t.status === 'new') t.status = 'working';
    if (outcome === 'conv' && ['new', 'working'].includes(t.status)) t.status = 'talked';
    if (outcome === 'appt') { t.status = 'appt'; ensureDealFromExpired(t); }
    if (outcome === 'dnc') t.status = 'dead';
  }
  if (type === 'contact' && t && outcome === 'dnc') t.dnc = true;
  save(); return a;
}

/* ---------- SOI math: 201 people -> $100K ---------- */
const TIERS = ['1st', '2nd', '3rd+'];
const tierCls = t => t === '1st' ? 't1' : t === '2nd' ? 't2' : t === '3rd+' ? 't3' : 't0';
const isPartner = c => /referral partner/i.test(c.tags || '');
function soiGCI(size, s = S.settings.soi) { return size * (s.yieldPct / 100) * s.price * (s.commPct / 100); }
function soiPeopleFor(gci, s = S.settings.soi) { const per = (s.yieldPct / 100) * s.price * (s.commPct / 100); return per ? Math.ceil(gci / per) : 0; }
/* The SOI that counts: tiered people who are not referral partners and not do-not-contact */
const activeSOI = () => S.contacts.filter(c => TIERS.includes(c.tier) && !c.dnc && !isPartner(c));
function cadenceFor(c) { return S.settings.soi.cadence[c.tier] || 90; }
function dueDate(c) { return c.lastTouch ? addDays(c.lastTouch, cadenceFor(c)) : today(); }
function overdueDays(c) { return daysBetween(dueDate(c), today()); }
function sphereHealth() {
  const list = activeSOI(); if (!list.length) return { pct: 0, ok: 0, n: 0 };
  const ok = list.filter(c => overdueDays(c) <= 0).length; return { pct: Math.round(ok / list.length * 100), ok, n: list.length };
}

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
const DEAL_TYPES = { listing: 'Listing', buyer: 'Buyer', inspection: 'Inspection' };
const STAGES = {
  listing: ['Appointment', 'Signed', 'Active', 'Under contract', 'Closed'],
  buyer: ['Consult', 'Signed', 'Showing', 'Under contract', 'Closed'],
  inspection: ['Booked', 'Inspected', 'Report sent', 'Paid']
};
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
  return String(t || '').replace(/\{first\}/g, first).replace(/\{address\}/g, x.address || 'your home').replace(/\{agent\}/g, me.agent).replace(/\{brokerage\}/g, me.brokerage).replace(/\{price\}/g, x.price ? fmt$(x.price) : 'your price').replace(/\{dom\}/g, x.dom || 'a number of');
}
/* Steps due today or overdue for active enrollments */
function dueSteps() {
  const out = [];
  for (const en of S.enroll) {
    if (en.status !== 'active') continue;
    const p = byId('plans', en.planId); if (!p) continue; const t = target(en.type, en.tid); if (!t) continue;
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
  const sources = ['Nate SOI', 'Facebook', 'Facebook', 'Instagram', 'Past client', 'Referral'];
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
    { type: 'listing', name: 'Ellison · 9021 Haggerty Rd', stage: 'Closed', price: 412000, commPct: 2.5, source: 'SOI', closeDate: addDays(t0, -40) },
    { type: 'inspection', name: 'Inspection · 553 Wayne Rd', stage: 'Booked', fee: 425, source: 'Agent referral' },
    { type: 'inspection', name: 'Inspection · 18240 Six Mile Rd', stage: 'Paid', fee: 450, source: 'Agent referral', closeDate: addDays(t0, -9) },
    { type: 'inspection', name: 'Inspection · 7712 Lilley Rd', stage: 'Report sent', fee: 400, source: 'SOI' }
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
    { name: '1st tier: monthly call', audience: 'contact', repeat: true, steps: [
      { day: 0, kind: 'call', title: 'Catch-up call (FORD: family, occupation, recreation, dreams)', body: 'No ask. Ask about their family, work, plans. Note one thing to follow up on.' },
      { day: 14, kind: 'text', title: 'Value text: something useful or personal', body: 'Hey {first}! Saw this and thought of you...' },
      { day: 30, kind: 'popby', title: 'Quarterly pop-by (every 3rd cycle)', body: 'Small seasonal gift. Ask: "Who do you know thinking about moving this year?"' }
    ] },
    { name: '2nd tier: every 60 days', audience: 'contact', repeat: true, steps: [
      { day: 0, kind: 'text', title: 'Personal text', body: 'Hey {first}, it\'s {agent}! How have you been?' },
      { day: 30, kind: 'social', title: 'Comment on a recent post or send a DM', body: 'Genuine comment. No pitch.' },
      { day: 60, kind: 'call', title: 'Check-in call', body: 'Catch up. Mention one market stat for their neighborhood.' }
    ] },
    { name: '3rd+: quarterly reminders', audience: 'contact', repeat: true, steps: [
      { day: 0, kind: 'email', title: 'Market update email', body: 'Subject: What your home is worth this quarter\n\nHi {first}, quick update on home values in your area...' },
      { day: 45, kind: 'social', title: 'Engage on social', body: 'Like or comment on something they posted.' },
      { day: 90, kind: 'mailer', title: 'Just-sold or market postcard', body: 'Postcard with a recent sale and your face. Keeps "real estate person" top of mind.' }
    ] },
    { name: 'New contact: welcome to my sphere', audience: 'contact', repeat: false, steps: [
      { day: 0, kind: 'text', title: 'Say hi and let them know what you do', body: 'Hey {first}! Adding you to my contacts. I help people buy and sell homes around here, so if real estate ever comes up, I\'m your person.' },
      { day: 3, kind: 'call', title: 'Ask the 3 questions', body: 'Confirm address, birthday, and whether they own or rent.' },
      { day: 10, kind: 'mailer', title: 'Handwritten note', body: 'Great catching up, {first}. Here if you ever need anything.' }
    ] }
  ].map(p => ({ id: uid(), ...p, steps: p.steps.map(s => ({ id: uid(), ...s })) }));
  const s = { v: 1, contacts, expireds, deals, plans, enroll: [], acts: [], settings: DEFAULT_SETTINGS(), sample: true };
  // a few enrollments and a month of activity so the dashboards have something to show
  const blitz = plans[0];
  expireds.filter(e => ['new', 'working'].includes(e.status)).slice(0, 12).forEach((e, i) => s.enroll.push({ id: uid(), planId: blitz.id, type: 'expired', tid: e.id, start: addDays(t0, -int(0, 6)), next: i % 3, status: 'active' }));
  contacts.filter(c => c.tier === '1st').forEach(c => s.enroll.push({ id: uid(), planId: plans[1].id, type: 'contact', tid: c.id, start: addDays(t0, -int(0, 35)), next: 0, status: 'active' }));
  for (let d = 0; d < 30; d++) {
    const n = int(3, 14);
    for (let k = 0; k < n; k++) {
      const isExp = r() < .55; const kind = isExp ? pick(['call', 'call', 'call', 'text', 'doorknock']) : pick(['call', 'text', 'text', 'email', 'popby', 'social']);
      const t = isExp ? pick(expireds) : pick(contacts);
      s.acts.push({ id: uid(), at: addDays(t0, -d), ts: Date.now() - d * 864e5 - k * 6e4, type: isExp ? 'expired' : 'contact', tid: t.id, kind, outcome: kind === 'call' ? pick(['noans', 'noans', 'vm', 'conv', 'conv', 'appt']) : 'sent', note: '' });
    }
  }
  s.acts.sort((a, b) => b.ts - a.ts);
  return s;
}
