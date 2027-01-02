/* ============================================================
   Off-market and pocket listings with buyer matching, lead routing
   rules for a team, the Accountability tab (scorecards and speed to
   lead), Fast Five call tasks, and self-hosted event pages with RSVPs.
   Porchside never sends a message: every one is a draft you send.
   ============================================================ */
NAV.splice(NAV.findIndex(n => n[0] === 'pipeline') + 1, 0, ['offmarket', 'Off-market']);
NAV.splice(NAV.findIndex(n => n[0] === 'goals'), 0, ['team', 'Accountability']);
NAV.splice(NAV.findIndex(n => n[0] === 'offmarket') + 1, 0, ['events', 'Events']);
Object.assign(ACT_KINDS, { pocketsent: 'Sent an off-market listing', evinvite: 'Event invite' }); NOT_TOUCH.add('pocketsent');
const TEAM = () => { S.team = S.team || { agents: [], rules: [], since: today(), rr: 0, goals: { convs: 175, appts: 5, signed: 1, closings: 1, speedMin: 5 } }; const t = S.team; t.agents = t.agents || []; t.rules = t.rules || []; t.goals = Object.assign({ convs: 175, appts: 5, signed: 1, closings: 1, speedMin: 5 }, t.goals || {}); return t; };
const ME = 'me';
const agentName = id => !id || id === ME ? ((S.settings && S.settings.agent && S.settings.agent !== 'Your Name') ? S.settings.agent.split(' ')[0] : 'You') : ((TEAM().agents.find(a => a.id === id) || {}).name || 'Unassigned');
const agentOptions = sel => [[ME, agentName(ME) === 'You' ? 'You' : agentName(ME) + ' (you)'], ...TEAM().agents.filter(a => a.active !== false).map(a => [a.id, a.name])].map(([k, v]) => `<option value="${k}"${(sel || ME) === k ? ' selected' : ''}>${esc(v)}</option>`).join('');

/* ---------- buyers for off-market deals ---------- */
const PROP_TYPES = { sf: 'Single family', mf: 'Multifamily', condo: 'Condo', land: 'Land', commercial: 'Commercial' };
const isInvestor = x => (x.paths || []).includes('investor') || x.path === 'investor' || /investor/i.test(x.tags || '') || /investor/i.test(leadSource(x, x.address && !x.first ? 'expired' : 'contact'));
const isPocketBuyer = x => !!(x.buyer && x.buyer.on) || isInvestor(x);
function buyerBlockHtml(x, type) {
  const b = x.buyer || {};
  return `<h3>Buyer for off-market deals</h3><label class="check small"><input type="checkbox" data-buyer="on" data-type="${type}" data-id="${x.id}"${b.on ? ' checked' : ''}> Send them my off-market and pocket listings${isInvestor(x) && !b.on ? ' <span class="muted">(already included as an investor)</span>' : ''}</label>
  ${b.on || isInvestor(x) ? `<div class="grid2" style="margin-top:6px"><label class="f"><span>Price from</span><input data-buyer="min" data-type="${type}" data-id="${x.id}" inputmode="numeric" value="${b.min || ''}"></label><label class="f"><span>Price up to</span><input data-buyer="max" data-type="${type}" data-id="${x.id}" inputmode="numeric" value="${b.max || ''}"></label><label class="f wide"><span>Areas (cities or ZIPs, blank for anywhere)</span><input data-buyer="areas" data-type="${type}" data-id="${x.id}" value="${esc(b.areas || '')}" placeholder="Detroit, 48206, Canton"></label></div><div class="inline small">${Object.entries(PROP_TYPES).map(([k, v]) => `<label class="chip-check"><input type="checkbox" data-buyer-type="${k}" data-type="${type}" data-id="${x.id}"${(b.types || []).includes(k) ? ' checked' : ''}> ${v}</label>`).join('')}<span class="muted">none ticked = any type</span></div>` : ''}`;
}
document.addEventListener('change', e => {
  const el = e.target.closest('[data-buyer],[data-buyer-type]'); if (!el) return;
  const x = byId(el.dataset.type === 'expired' ? 'expireds' : 'contacts', el.dataset.id); if (!x) return; x.buyer = x.buyer || {};
  if (el.dataset.buyerType) { const t = new Set(x.buyer.types || []); el.checked ? t.add(el.dataset.buyerType) : t.delete(el.dataset.buyerType); x.buyer.types = [...t]; }
  else if (el.dataset.buyer === 'on') { x.buyer.on = el.checked; if (el.checked) x.buyer.since = x.buyer.since || today(); }
  else if (el.dataset.buyer === 'areas') x.buyer.areas = el.value.trim();
  else x.buyer[el.dataset.buyer] = +String(el.value).replace(/[^\d.]/g, '') || 0;
  save(); toast('Saved'); if (el.dataset.buyer === 'on') reopenDetail();
});
function pocketMatches(L) {
  const out = []; const city = String(L.city || '').toLowerCase(), zip = String(L.zip || '');
  const fits = x => { const b = x.buyer || {}; const p = +L.price || 0;
    if (b.min && p && p < b.min) return false; if (b.max && p && p > b.max) return false;
    if ((b.types || []).length && L.type && !b.types.includes(L.type)) return false;
    if (b.areas) { const ar = b.areas.toLowerCase().split(/[,;]+/).map(s => s.trim()).filter(Boolean); if (ar.length && !ar.some(a => (city && city.includes(a)) || (zip && zip.startsWith(a)) || String(L.address || '').toLowerCase().includes(a))) return false; }
    return true; };
  S.contacts.forEach(c => { if (!c.dnc && isPocketBuyer(c) && fits(c)) out.push({ x: c, type: 'contact' }); });
  (S.expireds || []).forEach(e => { if (isPocketBuyer(e) && fits(e) && !(e.cid && out.some(o => o.x.id === e.cid))) out.push({ x: e, type: 'expired' }); });
  return out;
}
const pocketName = o => o.type === 'contact' ? fullName(o.x) : (o.x.owner || o.x.address || 'Owner');
const pocketFirst = o => o.type === 'contact' ? (o.x.first || 'there') : String(o.x.owner || '').split(/[\s,&]+/).filter(Boolean).slice(-1)[0] || 'there';
function pocketText(L, o) {
  const facts = [L.type && PROP_TYPES[L.type], L.beds && L.beds + ' bed', L.baths && L.baths + ' bath', L.sqft && (+L.sqft).toLocaleString() + ' sq ft'].filter(Boolean).join(', ');
  return `Hi ${pocketFirst(o)}, I have an off-market ${L.type === 'land' ? 'lot' : 'property'} you might like before it goes anywhere else: ${L.address}${L.city ? ', ' + L.city : ''}${L.price ? ' at ' + fmt$(L.price) : ''}${facts ? ' (' + facts + ')' : ''}.${L.blurb ? ' ' + L.blurb : ''} Want the details?`;
}

/* ---------- the Off-market tab ---------- */
views.offmarket = (main) => {
  S.pocket = S.pocket || [];
  const buyers = S.contacts.filter(c => !c.dnc && isPocketBuyer(c)).length + (S.expireds || []).filter(isPocketBuyer).length;
  main.innerHTML = `<div class="pad"><div class="head"><div><div class="eyebrow">Off-market and pocket listings</div><h1>Your off-market deals</h1><p class="lede">Add a pocket or off-market listing, and Porchside matches it to the people you've marked as buyers and to your investors, by price, area and type. You get a ready message for each one; you send them.</p></div><div class="inline"><button class="btn pri" data-act="pocket-new">Add an off-market listing</button></div></div>
  <div class="tiles"><div class="tile acc"><b>${S.pocket.filter(l => ['coming', 'offmarket'].includes(l.status)).length}</b><span>available now</span></div><div class="tile"><b>${buyers}</b><span>buyers and investors to match</span></div></div>
  <div class="callout warn" style="margin-top:12px"><b>Before you market one</b><div class="small">Have the seller's signed permission to keep it off the MLS. Under your MLS's rules, marketing a listing to the public, which can include a broad email or social post, may mean it has to go into the MLS within one business day. One-to-one messages to buyers you know are the safer route. Check with your broker if unsure.</div></div>
  ${S.pocket.length ? `<ul class="rows" style="margin-top:12px">${S.pocket.map(L => { const m = pocketMatches(L); const sent = (L.sent || []).length; return `<li class="row"><div class="row-main"><div class="row-t"><b>${esc(L.address)}</b>${L.city ? ', ' + esc(L.city) : ''} <span class="tag${['coming', 'offmarket'].includes(L.status) ? ' acc' : ''}">${esc(POCKET_ST[L.status] || L.status)}</span>${L.sellerOk ? '' : ' <span class="tag warn">No seller permission on file</span>'}</div><div class="row-s">${[L.price ? fmt$(L.price) : '', PROP_TYPES[L.type], L.beds && L.beds + ' bd', L.baths && L.baths + ' ba'].filter(Boolean).map(esc).join(' · ')} · ${m.length} matching buyer${m.length === 1 ? '' : 's'}${sent ? ' · sent to ' + sent : ''}</div></div><div class="row-act"><button class="btn sm pri" data-act="pocket-send" data-id="${L.id}">Send to buyers</button><button class="btn sm" data-act="pocket-edit" data-id="${L.id}">Edit</button></div></li>`; }).join('')}</ul>` : '<p class="empty" style="margin-top:12px">No off-market listings yet.</p>'}
  <h2>Marking buyers</h2><p class="small muted">On anyone's card (sphere, past clients or expired owners), tick "Send them my off-market and pocket listings" and set their price range, areas and property types. Anyone tagged Investor, on an investor path, or with Investor as their lead source is included automatically.</p></div>`;
};
const POCKET_ST = { coming: 'Coming soon', offmarket: 'Off-market', contract: 'Under contract', sold: 'Sold', withdrawn: 'Withdrawn' };
function pocketForm(id) {
  S.pocket = S.pocket || []; const L = id ? S.pocket.find(x => x.id === id) : { status: 'offmarket', type: 'sf' };
  const f = (k, l, attrs = '') => `<label class="f"><span>${l}</span><input name="${k}" value="${esc(L[k] || '')}" ${attrs}></label>`;
  const m = modal(`<h2>${id ? 'Edit' : 'Add'} an off-market listing</h2><form id="pf"><div class="grid2"><label class="f wide"><span>Address</span><input name="address" required value="${esc(L.address || '')}"></label>${f('city', 'City')}${f('zip', 'ZIP')}${f('price', 'Price', 'inputmode="numeric"')}<label class="f"><span>Type</span><select name="type">${Object.entries(PROP_TYPES).map(([k, v]) => `<option value="${k}"${L.type === k ? ' selected' : ''}>${v}</option>`).join('')}</select></label>${f('beds', 'Beds', 'inputmode="numeric"')}${f('baths', 'Baths', 'inputmode="decimal"')}${f('sqft', 'Sq ft', 'inputmode="numeric"')}<label class="f"><span>Status</span><select name="status">${Object.entries(POCKET_ST).map(([k, v]) => `<option value="${k}"${L.status === k ? ' selected' : ''}>${v}</option>`).join('')}</select></label><label class="f wide"><span>One-line pitch (goes in the message)</span><input name="blurb" value="${esc(L.blurb || '')}" placeholder="Fully rented duplex, $2,100 a month in rents"></label><label class="f wide"><span>Photos or details link</span><input name="link" value="${esc(L.link || '')}" placeholder="https://"></label><label class="f wide"><span>Notes (private)</span><textarea name="notes" rows="2">${esc(L.notes || '')}</textarea></label></div>
  <label class="check small"><input type="checkbox" name="sellerOk"${L.sellerOk ? ' checked' : ''}> The seller signed permission to market it off the MLS</label>
  <div class="mf">${id ? '<button type="button" class="btn ghost" data-del>Delete</button>' : ''}<button type="button" class="btn" data-x>Cancel</button><button class="btn pri">Save</button></div></form>`, { wide: true });
  m.querySelector('[data-x]').onclick = closeModal;
  const del = m.querySelector('[data-del]'); if (del) del.onclick = () => { closeModal(); confirmBox('Delete this off-market listing?', 'Delete', () => { S.pocket = S.pocket.filter(x => x.id !== id); save(); rerender(); }); };
  $('#pf').onsubmit = ev => { ev.preventDefault(); const d = Object.fromEntries(new FormData(ev.target)); const x = id ? L : { id: uid(), created: today(), sent: [] };
    if (d.link && !/^https:\/\//i.test(d.link.trim())) { toast('Use a link that starts with https://'); return; }
    Object.assign(x, { address: d.address.trim(), city: d.city.trim(), zip: d.zip.trim(), price: +String(d.price).replace(/[^\d.]/g, '') || 0, type: d.type, beds: +d.beds || 0, baths: +d.baths || 0, sqft: +String(d.sqft).replace(/\D/g, '') || 0, status: d.status, blurb: d.blurb.trim(), link: d.link.trim(), notes: d.notes, sellerOk: !!d.sellerOk });
    if (!id) S.pocket.unshift(x); save(); closeModal(); toast('Saved'); rerender(); if (!id) pocketSend(x.id); };
}
function pocketSend(id) {
  const L = (S.pocket || []).find(x => x.id === id); if (!L) return; const m0 = pocketMatches(L); L.sent = L.sent || [];
  const txt = o => pocketText(L, o) + (L.link ? ' ' + L.link : '');
  closeModal();
  const m = modal(`<h2>Send ${esc(L.address)} to buyers</h2><p class="small muted">${m0.length} matching buyer${m0.length === 1 ? '' : 's'}. Each message is a draft: open it in Messages or mail and send it yourself, then tick Sent.${L.sellerOk ? '' : ' <b class="warn-t">No seller permission on file yet.</b>'}</p>
  ${m0.length ? `<ul class="rows">${m0.map(o => { const ph = okPhones(o.type === 'expired' ? 'expired' : 'contact', o.x)[0], em = o.x.email; const done = L.sent.includes(o.x.id); return `<li class="row"><div class="row-main"><div class="row-t">${esc(pocketName(o))} ${o.type === 'expired' ? '<span class="tag">Expired owner</span>' : ''}${isInvestor(o.x) ? ' <span class="tag acc">Investor</span>' : ''}${done ? ' <span class="tag good">Sent</span>' : ''}</div><div class="row-s">${esc([ph, em].filter(Boolean).join(' · ')) || '<span class="warn-t">No phone or email</span>'}</div></div><div class="row-act">${draftBtns(txt(o), ph, em, 'Off-market: ' + L.address)}${done ? '' : `<button class="btn sm pri" data-pocket-sent="${o.x.id}" data-type="${o.type}">Sent</button>`}</div></li>`; }).join('')}</ul>
  <div class="inline" style="margin-top:8px"><button class="btn sm" data-pocket-csv>Download the list (CSV)</button></div>` : '<p class="empty">No buyers match yet. Mark buyers on their cards, or widen their price range or areas.</p>'}
  <div class="mf"><button class="btn pri" data-x>Done</button></div>`, { wide: true });
  m.querySelector('[data-x]').onclick = () => { closeModal(); rerender(); };
  const csv = m.querySelector('[data-pocket-csv]'); if (csv) csv.onclick = () => download('offmarket-' + normAddr(L.address).slice(0, 20) + '.csv', toCSV([['Name', 'Phone', 'Email', 'Message'], ...m0.map(o => [pocketName(o), allPhones(o.x)[0] || '', o.x.email || '', txt(o)])]));
  m.querySelectorAll('[data-pocket-sent]').forEach(b => b.onclick = () => { const xid = b.dataset.pocketSent; if (!L.sent.includes(xid)) L.sent.push(xid); S.acts.unshift({ id: uid(), at: today(), ts: Date.now(), type: b.dataset.type, tid: xid, kind: 'pocketsent', outcome: 'sent', note: 'Off-market: ' + L.address }); save(); pocketSend(id); });
}

/* ---------- lead routing ---------- */
const LEAD_TYPES = { any: 'Any lead', buyer: 'Buyer', seller: 'Seller', investor: 'Investor', expired: 'Expired or FISBO owner' };
function leadTypeOf(x, type) { if (type === 'expired') return 'expired'; if (isInvestor(x)) return 'investor'; const p = x.paths || (x.path ? [x.path] : []); return p.includes('seller') ? 'seller' : p.includes('buyer') ? 'buyer' : 'buyer'; }
function routeOne(x, type) {
  const t = TEAM(); const active = t.agents.filter(a => a.active !== false);
  const area = [x.city, x.zip, x.address].join(' ').toLowerCase(); const lt = leadTypeOf(x, type); const src = leadSource(x, type); const price = +(x.price || (x.buyer && x.buyer.max) || 0);
  for (const r of t.rules) {
    if (r.type && r.type !== 'any' && r.type !== lt) continue;
    if (r.source && r.source !== src) continue;
    if (r.area && !r.area.toLowerCase().split(/[,;]+/).map(s => s.trim()).filter(Boolean).some(a => area.includes(a))) continue;
    if (r.min && !(price >= r.min)) continue; if (r.max && !(price && price <= r.max)) continue;
    if (r.to === 'rr') { const pool = (r.pool && r.pool.length ? active.filter(a => r.pool.includes(a.id)) : active); if (!pool.length) return ME; const a = pool[t.rr++ % pool.length]; return a.id; }
    if (r.to === ME || active.some(a => a.id === r.to)) return r.to;
  }
  return ME;
}
/* New leads get an agent and a time stamp the first time Porchside sees them */
const INBOUND = /lofty|website|referral|open house|zillow|portal|sign call|facebook ad|event|goals page|fisbo|expired/i;
function stampNewLeads() {
  const t = TEAM(); let n = 0; const now = Date.now();
  const touch = (x, type) => {
    if (!x.seenTs) { x.seenTs = (x.created && x.created === today()) ? now : (x.created ? parseD(x.created).getTime() : now); n++; }
    if (!x.assignedTo && (x.created || '') >= t.since) { x.assignedTo = routeOne(x, type); n++; }
  };
  S.contacts.forEach(c => touch(c, 'contact')); (S.expireds || []).forEach(e => touch(e, 'expired'));
  if (n) save();
}

/* ---------- Fast Five call tasks in Porchside (the same calls Lofty's Fast Five plan sets) ---------- */
const FF_KEY = 'fastFive';
function fastFivePlan() {
  let p = S.plans.find(x => x.key === FF_KEY);
  if (!p) { p = { id: uid(), key: FF_KEY, name: 'Fast Five: new lead calls', audience: 'contact', repeat: false, steps: [
    { day: 0, kind: 'call', title: 'Fast Five call 1: call right away', body: 'Hi {first}, this is {agent} with {brokerage}. I saw you were looking at homes and wanted to make sure you got what you needed. Where are you hoping to live?' },
    { day: 2, kind: 'call', title: 'Fast Five call 2', body: 'Hi {first}, {agent} again. What has you thinking about a move right now?' },
    { day: 5, kind: 'call', title: 'Fast Five call 3', body: 'Hi {first}, last check-in from me this week. Still looking? I can put together a quick plan for you.' }
  ] }; S.plans.push(p); }
  return p;
}
function startFastFive() {
  const p = fastFivePlan(); let n = 0; const cut = addDays(today(), -45);
  for (const c of S.contacts) {
    if (c.dnc || c.paused || isPartner(c) || isRecruit(c)) continue;
    if (!(c.loftyId || INBOUND.test(leadSource(c, 'contact')))) continue;
    if ((c.created || '') < cut || /^(facebook|instagram)$/i.test(c.source || '') && !c.loftyId) continue;
    if (S.enroll.some(x => x.planId === p.id && x.tid === c.id)) continue;
    if (S.acts.some(a => a.type === 'contact' && a.tid === c.id && ['conv', 'appt'].includes(a.outcome))) continue; /* already talking: Fast Five is for reaching them the first time */
    S.enroll.push({ id: uid(), planId: p.id, type: 'contact', tid: c.id, start: c.created || today(), next: 0, status: 'active' }); n++;
  }
  if (n) save(); return n;
}

/* ---------- speed to lead ---------- */
function speedRows(days = 30) {
  const cut = addDays(today(), -days); const rows = [];
  const scan = (x, type) => {
    if ((x.created || '') < cut) return;
    if (type === 'contact' && !(x.loftyId || INBOUND.test(leadSource(x, 'contact')))) return;
    const start = x.seenTs || (x.created ? parseD(x.created).getTime() : null); if (!start) return;
    const first = S.acts.filter(a => a.type === type && a.tid === x.id && !NOT_TOUCH.has(a.kind) && a.src !== 'lofty' && a.kind !== 'note').sort((a, b) => (a.ts || 0) - (b.ts || 0))[0];
    rows.push({ x, type, start, first, mins: first && first.ts ? Math.max(0, (first.ts - start) / 60000) : null, agent: x.assignedTo || ME });
  };
  S.contacts.forEach(c => scan(c, 'contact')); (S.expireds || []).forEach(e => scan(e, 'expired'));
  return rows;
}
const fmtMins = m => m == null ? 'not yet' : m < 1 ? 'under a minute' : m < 60 ? Math.round(m) + ' min' : m < 1440 ? (m / 60).toFixed(1) + ' hours' : Math.round(m / 1440) + ' days';

/* ---------- the Accountability tab ---------- */
views.team = (main) => {
  const t = TEAM(); const g = t.goals; const wk = addDays(today(), -6), mo = today().slice(0, 7);
  const agents = [{ id: ME, name: agentName(ME) === 'You' ? 'You' : agentName(ME) + ' (you)' }, ...t.agents.filter(a => a.active !== false)];
  const owner = (type, id) => { const x = target(type, id); return (x && x.assignedTo) || ME; };
  const dealOwner = d => d.assignedTo || (d.srcType ? owner(d.srcType, d.srcId) : ME);
  const sp = speedRows();
  const cards = agents.map(a => {
    const acts = S.acts.filter(x => x.at >= wk && (x.type === 'contact' || x.type === 'expired') && owner(x.type, x.tid) === a.id && !NOT_TOUCH.has(x.kind) && x.src !== 'lofty');
    const convs = acts.filter(x => ['conv', 'appt', 'attended'].includes(x.outcome)).length, appts = acts.filter(x => x.outcome === 'appt').length;
    const signed = S.deals.filter(d => dealOwner(d) === a.id && [...PREP_STAGES, ...PENDING_STAGES].includes(d.stage) && (d.updated || d.created || '') >= wk).length;
    const closings = S.deals.filter(d => dealOwner(d) === a.id && isClosed(d) && (d.closeDate || '').startsWith(mo)).length;
    const mine = sp.filter(r => r.agent === a.id); const timed = mine.filter(r => r.mins != null); const fast = timed.filter(r => r.mins <= g.speedMin).length;
    const med = timed.length ? timed.map(r => r.mins).sort((x, y) => x - y)[Math.floor(timed.length / 2)] : null;
    const items = [['Conversations this week', convs, g.convs], ['Appointments this week', appts, g.appts], ['Listings or buyers signed this week', signed, g.signed], ['Closings this month', closings, g.closings], [`New leads reached within ${g.speedMin} min`, fast, mine.length || 0]];
    const score = Math.round(items.reduce((s, [, v, goal]) => s + (goal ? Math.min(1, v / goal) : 1), 0) / items.length * 100);
    return { a, items, score, med, waiting: mine.filter(r => r.mins == null).length, total: mine.length };
  }).sort((x, y) => y.score - x.score);
  const waiting = sp.filter(r => r.mins == null).sort((a, b) => a.start - b.start);
  main.innerHTML = `<div class="pad"><div class="head"><div><div class="eyebrow">Accountability</div><h1>Team scorecards</h1><p class="lede">Everyone ranked against this week's goals, green when they hit it and red when they don't, with speed to lead for every new lead in the last 30 days.</p></div></div>
  <div class="cols2">${cards.map((c, i) => `<section class="card"><div class="inline" style="justify-content:space-between"><h3 style="margin:0">${i + 1}. ${esc(c.a.name)}</h3><span class="score ${scoreCls(c.score)}">${c.score}</span></div><ul class="funnel" style="margin-top:8px">${c.items.map(([l, v, goal]) => `<li><span>${l}</span><span class="bar"><i style="width:${goal ? clamp(v / goal * 100, 0, 100) : 100}%"></i></span><b class="${goal && v >= goal ? 'good-t' : goal ? 'crit-t' : ''}">${v}${goal ? ' / ' + goal : ''}</b></li>`).join('')}</ul><p class="small muted" style="margin-top:6px">Speed to lead: ${c.total ? `typical first touch ${fmtMins(c.med)}${c.waiting ? `, <span class="crit-t">${c.waiting} not reached yet</span>` : ''}` : 'no new leads in 30 days'}</p></section>`).join('')}</div>
  <h2>Speed to lead</h2><p class="lede" style="margin:-4px 0 10px">Time from when a lead reached Porchside to the first call, text, email or visit logged by a person. Lofty's automatic emails don't count here. Instant replies need an automatic first text in Lofty; a person can aim for under ${g.speedMin} minutes.</p>
  ${waiting.length ? `<h3>Not reached yet</h3><ul class="rows">${waiting.slice(0, 15).map(r => `<li class="row sev-3"><div class="row-main"><div class="row-t"><button class="namelink" data-act="${r.type === 'contact' ? 'open-contact' : 'open-expired'}" data-id="${r.x.id}">${esc(r.type === 'contact' ? fullName(r.x) : (r.x.owner || r.x.address))}</button> <span class="small muted">${esc(leadSource(r.x, r.type))} · ${esc(agentName(r.agent))}</span></div><div class="row-s">Came in ${niceDate(r.x.created)} · waiting ${fmtMins((Date.now() - r.start) / 60000)}</div></div><div class="row-act">${okPhones(r.type, r.x)[0] ? `<a class="btn sm pri" href="${telHref(okPhones(r.type, r.x)[0])}" data-act="open-log" data-type="${r.type}" data-id="${r.x.id}" data-kind="call">Call</a>` : ''}</div></li>`).join('')}</ul>` : '<p class="empty">Every new lead from the last 30 days has been reached.</p>'}
  <h2>Team and goals</h2>
  <div class="grid3">${[['convs', 'Conversations a week'], ['appts', 'Appointments a week'], ['signed', 'Signed a week'], ['closings', 'Closings a month'], ['speedMin', 'Speed to lead goal (minutes)']].map(([k, l]) => `<label class="f"><span>${l}</span><input type="number" data-tg="${k}" value="${g[k]}"></label>`).join('')}</div>
  <ul class="rows">${t.agents.map(a => `<li class="row"><div class="row-main"><div class="row-t">${esc(a.name)} <span class="small muted">${esc(a.role || '')}</span>${a.active === false ? ' <span class="tag">Inactive</span>' : ''}</div><div class="row-s">${esc([a.phone, a.email].filter(Boolean).join(' · '))}</div></div><div class="row-act"><button class="btn sm ghost" data-act="agent-toggle" data-id="${a.id}">${a.active === false ? 'Make active' : 'Make inactive'}</button></div></li>`).join('') || '<li class="empty">Just you for now. Add agents as the team grows.</li>'}</ul>
  <form id="agf" class="inline" style="margin-top:8px"><input name="name" placeholder="Agent name" required><input name="role" placeholder="Role (buyer's agent, ISA…)"><input name="phone" placeholder="Phone" inputmode="tel"><input name="email" placeholder="Email" type="email"><button class="btn sm pri">Add agent</button></form>
  <h2>Lead routing rules</h2><p class="lede" style="margin:-4px 0 10px">Checked top to bottom on every new lead; the first rule that fits picks the agent. Anything no rule fits goes to you. Change who has a lead any time on their card.</p>
  ${t.rules.length ? `<ul class="rows">${t.rules.map((r, i) => `<li class="row"><div class="row-main"><div class="row-t">${i + 1}. ${esc(LEAD_TYPES[r.type || 'any'])}${r.source ? ' from ' + esc(r.source) : ''}${r.area ? ' in ' + esc(r.area) : ''}${r.min || r.max ? ' · ' + (r.min ? fmtK(r.min) : '$0') + ' to ' + (r.max ? fmtK(r.max) : 'any') : ''}</div><div class="row-s">Goes to ${r.to === 'rr' ? 'the next agent in turn' : esc(agentName(r.to))}</div></div><div class="row-act">${i ? `<button class="btn sm ghost" data-act="rule-up" data-i="${i}">Move up</button>` : ''}<button class="btn sm ghost" data-act="rule-del" data-i="${i}">Remove</button></div></li>`).join('')}</ul>` : '<p class="empty">No rules yet: every lead goes to you.</p>'}
  ${sourceList()}<form id="rlf" class="inline" style="margin-top:8px"><select name="type">${Object.entries(LEAD_TYPES).map(([k, v]) => `<option value="${k}">${v}</option>`).join('')}</select><input name="source" list="leadsrcs" placeholder="Lead source (any)"><input name="area" placeholder="Areas (any)"><input name="min" placeholder="Price from" inputmode="numeric" style="width:100px"><input name="max" placeholder="Price to" inputmode="numeric" style="width:100px"><select name="to"><option value="rr">Next agent in turn</option>${agentOptions(ME)}</select><button class="btn sm pri">Add rule</button></form>
  </div>`;
  $$('[data-tg]', main).forEach(i => i.onchange = () => { t.goals[i.dataset.tg] = +i.value || 0; save(); rerender(); });
  $('#agf').onsubmit = e => { e.preventDefault(); const f = Object.fromEntries(new FormData(e.target)); t.agents.push({ id: uid(), name: f.name.trim(), role: f.role.trim(), phone: normPhone(f.phone), email: f.email.trim(), active: true }); save(); toast('Agent added'); rerender(); };
  $('#rlf').onsubmit = e => { e.preventDefault(); const f = Object.fromEntries(new FormData(e.target)); t.rules.push({ id: uid(), type: f.type, source: f.source.trim(), area: f.area.trim(), min: +String(f.min).replace(/\D/g, '') || 0, max: +String(f.max).replace(/\D/g, '') || 0, to: f.to }); save(); toast('Rule added'); rerender(); };
};
function assignHtml(x, type) { return `<label class="f" style="margin-top:8px"><span>Assigned to</span><select data-assign="${type}" data-id="${x.id}">${agentOptions(x.assignedTo)}</select></label>`; }
document.addEventListener('change', e => { const el = e.target.closest('[data-assign]'); if (!el) return; const x = byId(el.dataset.assign === 'expired' ? 'expireds' : 'contacts', el.dataset.id); if (x) { x.assignedTo = el.value; save(); toast('Assigned to ' + agentName(el.value)); } });

/* ---------- self-hosted events: a public page with an RSVP form ---------- */
const EVENT_PAGE = 'https://start.reagentnathaniel.com/events/?e=';
async function publishEvent(e, on) {
  if (typeof sb === 'undefined' || !sb || typeof me === 'undefined' || !me) { toast('Sign in to Porchside to publish an event page'); return false; }
  e.pageId = e.pageId || (uid() + uid());
  if (e.giveaway) { gwRefill(e); if (on) { const why = gwBlocker(e); if (why) { save(); toast(why); return false; } } }
  if (e.giveaway) e.rulesAt = e.rulesAt && e.rulesText === e.rules ? e.rulesAt : new Date().toISOString().slice(0, 16), e.rulesText = e.rules;
  const data = { name: e.name, date: e.date, time: e.time || '', end: e.end || '', place: e.place || '', address: e.address || '', about: e.about || '', host: S.settings.agent !== 'Your Name' ? S.settings.agent : '', brokerage: S.settings.brokerage !== 'Your Brokerage' ? S.settings.brokerage : '', capacity: +e.capacity || 0, askPhone: !!e.askPhone, ...(e.interest ? { interest: true } : {}), ...(e.cohost ? { cohost: e.cohost } : {}), ...(e.giveaway ? { giveaway: true, opens: e.opens || '', closes: e.closes || '', draw: e.date, prize: e.prize || '', value: e.value || '', rules: e.rules || '', rulesAt: e.rulesAt || '' } : {}) };
  const { error } = await sb.from('event_pages').upsert({ id: e.pageId, owner_id: me.id, data, published: !!on, updated_at: new Date().toISOString() }, { onConflict: 'id' });
  if (error) { toast("Couldn't publish: " + (error.message || 'try again')); return false; }
  e.published = !!on; save(); return true;
}
let rsvpBusy = false, rsvpAt = 0;
async function pullRsvps(force) {
  if (rsvpBusy || typeof sb === 'undefined' || !sb || typeof me === 'undefined' || !me || !(S.events || []).some(e => e.pageId)) return;
  if (!force && Date.now() - rsvpAt < 2 * 60 * 1000) return; rsvpBusy = true; rsvpAt = Date.now();
  try {
    const { data, error } = await sb.from('event_rsvps').select('*').order('created_at').limit(2000); if (error || !data) return;
    let added = 0;
    for (const r of data) {
      const ev = S.events.find(x => x.pageId === r.event_id); if (!ev) continue; ev.web = ev.web || [];
      if (ev.web.some(w => w.id === r.id)) continue;
      const em = String(r.email || '').trim().toLowerCase(), ph = mDigits(r.phone || '');
      let c = S.contacts.find(x => (em && String(x.email || '').toLowerCase() === em) || (ph.length === 10 && allPhones(x).some(p => mDigits(p) === ph)));
      if (ev.giveaway) { c = gwTakeEntry(ev, r, c); ev.web.push({ id: r.id, cid: c.id, name: r.name, guests: 1, at: r.created_at, isNew: !!c.__new, zip: (r.extra || {}).zip || '', heard: (r.extra || {}).heard || '' }); delete c.__new; ev.invited = ev.invited || []; if (!ev.invited.includes(c.id)) ev.invited.push(c.id); ev.rsvp = ev.rsvp || []; if (!ev.rsvp.includes(c.id)) ev.rsvp.push(c.id); added++; continue; }
      if (!c) { const parts = String(r.name || '').trim().split(/\s+/); c = { id: uid(), first: parts.shift() || '', last: parts.join(' '), phone: '', email: r.email || '', address: '', tier: '', source: 'Event RSVP', tags: '', created: today(), lat: null, lng: null, notes: 'RSVP for ' + ev.name }; setPhones(c, [r.phone || '']); S.contacts.push(c); }
      const x = r.extra || {};
      if (x.kind === 'class') classRsvp(ev, r, c, x);
      ev.web.push({ id: r.id, cid: c.id, name: r.name, guests: r.guests || 1, note: r.note || '', at: r.created_at, ...(x.kind === 'class' ? { interest: x.interest || '', timeline: x.timeline || '', cohostOk: !!x.cohostOk, email: r.email || '', phone: r.phone || '' } : {}) });
      ev.invited = ev.invited || []; if (!ev.invited.includes(c.id)) ev.invited.push(c.id);
      ev.rsvp = ev.rsvp || []; if (!ev.rsvp.includes(c.id)) ev.rsvp.push(c.id);
      added++;
    }
    if (added) { save(); toast(added + ' new ' + (S.events.some(x => x.giveaway) ? 'entr' + (added === 1 ? 'y' : 'ies') + ' or RSVP' + (added === 1 ? '' : 's') : 'RSVP' + (added === 1 ? '' : 's'))); if (route === 'soi') rerender(); }
  } catch (err) {} finally { rsvpBusy = false; }
}
/* Class RSVPs: what brings them becomes a hand-raise, so Lofty's plans pick up the follow-up */
const CLASS_INTEREST = { 'buyer-first': 'First-time buyer', buyer: 'Buyer', seller: 'Homeowner, may sell', investor: 'Investor', learning: 'Just learning' };
function classRsvp(ev, r, c, x) {
  const tag = 'Class: ' + ev.name; if (!hasTag(c, tag)) setTag(c, tag, true);
  if (x.interest === 'buyer-first' && !hasTag(c, 'First-time buyer')) setTag(c, 'First-time buyer', true);
  if (x.consentText && !c.consent) c.consent = { email: false, text: true, at: String(r.created_at || '').slice(0, 10), wording: x.textWording || '', from: ev.name };
  const path = { 'buyer-first': 'buyer', buyer: 'buyer', seller: 'seller', investor: 'investor' }[x.interest];
  const tl = TIMELINES[x.timeline] ? x.timeline : '12+';
  if (path && (!c.handoff || c.handoff === 'done')) handRaise(c, [path], tl, 0, 'RSVP for ' + ev.name + (x.cohostOk ? ' · OK for ' + (x.cohost || 'the co-host') + ' to call' : ''));
  else logAct('contact', c.id, 'note', '', 'RSVP for ' + ev.name + ' · ' + (CLASS_INTEREST[x.interest] || 'class') + (x.cohostOk ? ' · OK for ' + (x.cohost || 'the co-host') + ' to call' : ''));
}
/* The n-th weekday of next month, so a monthly class keeps its slot (2nd Tuesday stays 2nd Tuesday) */
function nextMonthSameSlot(iso) {
  const d = parseD(iso); const n = Math.ceil(d.getDate() / 7), wd = d.getDay();
  const f = new Date(d.getFullYear(), d.getMonth() + 1, 1); let day = 1 + ((wd - f.getDay() + 7) % 7) + (n - 1) * 7;
  const last = new Date(f.getFullYear(), f.getMonth() + 1, 0).getDate(); if (day > last) day -= 7;
  const t = new Date(f.getFullYear(), f.getMonth(), day); return t.getFullYear() + '-' + String(t.getMonth() + 1).padStart(2, '0') + '-' + String(t.getDate()).padStart(2, '0');
}
function cohostList(e) { return (e.web || []).filter(w => w.cohostOk).map(w => [w.name, w.email, w.phone, CLASS_INTEREST[w.interest] || '', TIMELINES[w.timeline] || ''].filter(Boolean).join(' · ')).join('\n'); }
function eventDetailsHtml(e) {
  if (e.giveaway) return gwDetailsHtml(e);
  const link = e.pageId ? EVENT_PAGE + e.pageId : '';
  const yes = (e.rsvp || []).length, heads = (e.web || []).reduce((s, w) => s + (+w.guests || 1), 0);
  return `<details${e.pageId ? '' : ' open'} style="margin:8px 0"><summary><b>Event page and RSVPs</b>${e.published ? ' <span class="tag good">Page is live</span>' : ''}</summary>
  <div class="grid2" style="margin-top:8px"><label class="f"><span>Starts</span><input type="time" data-ev="time" value="${esc(e.time || '')}"></label><label class="f"><span>Ends</span><input type="time" data-ev="end" value="${esc(e.end || '')}"></label><label class="f"><span>Place name</span><input data-ev="place" value="${esc(e.place || '')}"></label><label class="f"><span>Address</span><input data-ev="address" value="${esc(e.address || '')}"></label><label class="f"><span>Spots (0 for no limit)</span><input type="number" data-ev="capacity" value="${+e.capacity || 0}"></label><label class="check small" style="align-self:end"><input type="checkbox" data-ev="askPhone"${e.askPhone ? ' checked' : ''}> Ask for a phone number</label><label class="check small" style="align-self:end"><input type="checkbox" data-ev="interest"${e.interest ? ' checked' : ''}> Class: ask what brings them and when</label><label class="f"><span>Co-host, name and company (optional)</span><input data-ev="cohost" value="${esc(e.cohost || '')}" placeholder="Mike Pietila, Nebo Lending"></label><label class="f wide"><span>About the event</span><textarea rows="3" data-ev="about">${esc(e.about || '')}</textarea></label></div>
  <div class="inline"><button class="btn sm pri" data-act="ev-publish" data-id="${e.id}">${e.published ? 'Update the page' : 'Publish the RSVP page'}</button>${e.published ? `<button class="btn sm ghost" data-act="ev-unpublish" data-id="${e.id}">Close RSVPs</button>` : ''}</div>
  ${link && e.published ? `<p class="small" style="margin-top:8px">Your page: <a href="${esc(link)}" target="_blank" rel="noopener">${esc(link)}</a> <button class="btn sm" data-act="g-copy" data-text="${esc(link)}">Copy link</button></p><p class="small">${(e.web || []).length} RSVP${(e.web || []).length === 1 ? '' : 's'} from the page${heads ? ` (${heads} people with guests)` : ''}${+e.capacity ? ` of ${e.capacity} spots` : ''} · ${yes} saying yes in all</p>
  <div class="inline small"><span class="muted">Invite draft:</span>${draftBtns(`You're invited: ${e.name} on ${niceDate(e.date)}${e.time ? ' at ' + e.time : ''}${e.place ? ', ' + e.place : ''}. Save your spot here: ${link}`, '', '', e.name)}</div>` : '<p class="small muted" style="margin-top:6px">Publish to get a free RSVP page you can share in texts, emails and posts. RSVPs land on this guest list, and anyone new is added to your sphere.</p>'}
  ${e.interest ? (() => { const w = e.web || []; const by = k => w.filter(x => x.interest === k).length; const ok = w.filter(x => x.cohostOk).length; return `<p class="small" style="margin-top:8px">What brings them: ${Object.keys(CLASS_INTEREST).map(k => `${CLASS_INTEREST[k]} ${by(k)}`).join(' · ')}</p>${e.cohost ? `<div class="inline small"><span class="muted">${ok} said it's OK for ${esc(e.cohost)} to contact them.</span>${ok ? `<button class="btn sm" data-act="g-copy" data-text="${esc(cohostList(e))}">Copy that list for ${esc(e.cohost.split(',')[0])}</button>` : ''}</div>` : ''}`; })() : ''}
  <div class="inline" style="margin-top:8px"><button class="btn sm" data-act="ev-repeat" data-id="${e.id}">Set up next month's (${niceDate(nextMonthSameSlot(e.date))})</button></div>
  ${e.date < today() && (e.attended || []).length ? `<div class="inline small" style="margin-top:8px"><span class="muted">Thank-you draft for the ${(e.attended || []).length} who came:</span>${draftBtns(`Thank you for coming to ${e.name}! It was great to see you. If anyone you know is thinking about buying or selling this year, I'd love to help.`, '', '', 'Thank you for coming')}</div>` : ''}
  </details>`;
}
document.addEventListener('change', ev => { const el = ev.target.closest('[data-ev]'); if (!el) return; const box = el.closest('[data-event]'); const id = box && box.dataset.event; const e = id && byId('events', id); if (!e) return; const k = el.dataset.ev; e[k] = el.type === 'checkbox' ? el.checked : k === 'capacity' ? (+el.value || 0) : el.value.trim(); save(); });
document.addEventListener('click', async ev => {
  const a = ev.target.closest('[data-act]'); if (!a) return; const d = a.dataset;
  switch (d.act) {
    case 'pocket-new': pocketForm(); break;
    case 'pocket-edit': pocketForm(d.id); break;
    case 'pocket-send': pocketSend(d.id); break;
    case 'agent-toggle': { const ag = TEAM().agents.find(x => x.id === d.id); if (ag) { ag.active = ag.active === false; save(); rerender(); } break; }
    case 'rule-del': TEAM().rules.splice(+d.i, 1); save(); rerender(); break;
    case 'rule-up': { const r = TEAM().rules; const i = +d.i; [r[i - 1], r[i]] = [r[i], r[i - 1]]; save(); rerender(); break; }
    case 'gw-draw': gwDraw(d.id); break;
    case 'gw-new': gwForm(); break;
    case 'ev-repeat': { const e = byId('events', d.id); if (!e) break; const date = nextMonthSameSlot(e.date); const have = S.events.find(x => x.name === e.name && x.date === date); if (have) { openEvent(have.id); break; } const nev = { id: uid(), name: e.name, kind: e.kind, date, time: e.time || '', end: e.end || '', place: e.place || '', address: e.address || '', about: e.about || '', capacity: +e.capacity || 0, askPhone: !!e.askPhone, interest: !!e.interest, cohost: e.cohost || '', invited: [], rsvp: [], attended: [] }; S.events.push(nev); save(); toast('Next month\'s is set up for ' + niceDate(date) + '. Check the place, then publish its page.'); openEvent(nev.id); break; }
    case 'ev-publish': case 'ev-unpublish': { const e = byId('events', d.id); if (!e) break; a.disabled = true; const ok = await publishEvent(e, d.act === 'ev-publish'); a.disabled = false; if (ok) { toast(d.act === 'ev-publish' ? 'Your RSVP page is live' : 'RSVPs closed'); openEvent(e.id); } break; }
  }
});

/* Keep new leads stamped, routed and on Fast Five, and pull event RSVPs, whenever a screen draws */
const _renderTeam = render;
render = function () { try { if (S && S.contacts) { stampNewLeads(); startFastFive(); pullRsvps(false); } } catch (err) { console.error(err); } return _renderTeam.apply(this, arguments); };

/* ---------- the Events tab ---------- */
views.events = (main) => {
  S.events = S.events || []; const t = today();
  const up = S.events.filter(e => e.date >= t).sort((a, b) => a.date.localeCompare(b.date)), past = S.events.filter(e => e.date < t).sort((a, b) => b.date.localeCompare(a.date));
  const row = e => { if (e.giveaway) return gwRowHtml(e); const d = parseD(e.date); const web = (e.web || []).length; const heads = (e.web || []).reduce((s, w) => s + (+w.guests || 1), 0);
    return `<li class="row"><div class="evdate"><small>${d.toLocaleDateString(undefined, { month: 'short' })}</small><b>${d.getDate()}</b></div><div class="row-main"><div class="row-t"><b>${esc(e.name)}</b> ${e.published ? '<span class="tag good">RSVP page live</span>' : e.pageId ? '<span class="tag">RSVPs closed</span>' : '<span class="tag">No RSVP page yet</span>'}</div><div class="row-s">${esc([e.time ? e.time + (e.end ? ' to ' + e.end : '') : '', e.place, e.address].filter(Boolean).join(' · ')) || 'Add a time and place'} · ${e.date < t ? `${(e.attended || []).length} came` : `${(e.rsvp || []).length} said yes${web ? ` (${web} from the page, ${heads} people)` : ''}${+e.capacity ? ' of ' + e.capacity + ' spots' : ''} · ${(e.invited || []).length} invited`}</div></div><div class="row-act">${e.published ? `<button class="btn sm" data-act="g-copy" data-text="${esc(EVENT_PAGE + e.pageId)}">Copy RSVP link</button>` : ''}<button class="btn sm pri" data-act="open-event" data-id="${e.id}">${e.date < t ? 'Attendance' : e.published ? 'Guest list' : 'Set up and publish'}</button></div></li>`; };
  main.innerHTML = `<div class="pad"><div class="head"><div><div class="eyebrow">Events</div><h1>Your events</h1><p class="lede">Plan an event, publish a free RSVP page and share its link in texts, emails and posts. Every RSVP lands on the guest list, and anyone new joins your sphere. No Eventbrite needed.</p></div><div class="inline"><button class="btn" data-act="gw-new">Set up a giveaway</button><button class="btn pri" data-act="new-event">Plan an event</button></div></div>
  <div class="tiles"><div class="tile acc"><b>${up.length}</b><span>coming up</span></div><div class="tile"><b>${up.filter(e => e.published).length}</b><span>RSVP pages live</span></div><div class="tile good"><b>${up.reduce((s, e) => s + (e.rsvp || []).length, 0)}</b><span>RSVPs for coming events</span></div><div class="tile"><b>${past.reduce((s, e) => s + (e.attended || []).length, 0)}</b><span>people at past events</span></div></div>
  <h2>Coming up</h2>${up.length ? `<ul class="rows evrows">${up.map(row).join('')}</ul>` : `<div class="rows"><p class="empty">No events planned yet. <button class="linkb" data-act="new-event">Plan your first one</button>: a spring plant day, a summer pop-up, a client party or a charity drive.</p></div>`}
  ${past.length ? `<h2>Past events</h2><ul class="rows evrows">${past.map(row).join('')}</ul>` : ''}
  </div>`;
  pullRsvps(false);
};

/* ---------- the left menu: every tab has its own icon, grouped into sections you can open and close ---------- */
Object.assign(ICONS, {
  growth: '<path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/>',
  team: '<circle cx="8" cy="8" r="3"/><circle cx="17" cy="9" r="2.5"/><path d="M2 20c0-3.3 2.7-6 6-6s6 2.7 6 6M14 20c0-2.5 1.5-4.5 3-4.5s4 1.5 4 4.5"/>',
  offmarket: '<path d="M3 11l9-7 9 7v9H3z"/><rect x="9" y="13" width="6" height="7"/><path d="M12 8.5v.01"/>',
  events: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4"/><path d="M12 13.5l1.2 2.4 2.6.4-1.9 1.8.5 2.6-2.4-1.3-2.4 1.3.5-2.6-1.9-1.8 2.6-.4z"/>',
  more: '<circle cx="5" cy="12" r="1.5"/><circle cx="12" cy="12" r="1.5"/><circle cx="19" cy="12" r="1.5"/>'
});
Object.assign(SHORT, { offmarket: 'Off-market', team: 'Team' });
const NAV_GROUPS = [
  ['', ['today']],
  ['People', ['soi', 'expireds', 'events']],
  ['Deals', ['pipeline', 'offmarket', 'map']],
  ['Marketing', ['plans', 'social']],
  ['Business', ['growth', 'team', 'goals']],
  ['', ['settings']]
];
const NAV_MOBILE = ['today', 'soi', 'expireds', 'pipeline'];
/* Sections start closed. Hovering opens one, and it stays open while the mouse is anywhere in the menu,
   so nothing shifts under the cursor on the way to the next section. Leaving the menu closes them after a short pause.
   A click on a section's name keeps it open. */
const navHover = new Set(); let navCloseT = null, navWired = false;
function navCloseHovered() { const o = navOpen(); document.querySelectorAll('#nav details.nav-g').forEach(d => { if (navHover.has(d.dataset.g) && o[d.dataset.g] !== true) d.open = false; }); navHover.clear(); }
const navOpen = () => { try { return JSON.parse(localStorage.getItem('porchside-nav2') || '{}'); } catch (e) { return {}; } };
renderNav = function () {
  const cnt = navCounts(); const labels = Object.fromEntries(NAV); const open = navOpen();
  const known = new Set(NAV_GROUPS.flatMap(g => g[1])); const extra = NAV.map(n => n[0]).filter(k => !known.has(k));
  const groups = NAV_GROUPS.map(([g, keys], i) => [g, i === NAV_GROUPS.length - 2 ? [...keys, ...extra] : keys]);
  const link = k => labels[k] ? `<a class="nav-i${route === k ? ' on' : ''}" href="#/${k}">${ico(k)}<span>${labels[k]}</span>${cnt[k] ? `<b>${cnt[k] > 999 ? '999+' : cnt[k]}</b>` : ''}</a>` : '';
  $('#nav').innerHTML = groups.map(([g, keys]) => {
    if (!g) return keys.map(link).join('');
    const here = keys.includes(route); const isOpen = open[g] === true || navHover.has(g);
    const sum = keys.reduce((s, k) => s + (cnt[k] || 0), 0);
    return `<details class="nav-g${here ? ' here' : ''}"${isOpen ? ' open' : ''} data-g="${g}"><summary class="nav-h"><span>${g}</span>${sum ? `<b>${sum > 999 ? '999+' : sum}</b>` : ''}</summary>${keys.map(link).join('')}</details>`;
  }).join('');
  const navEl = $('#nav');
  if (!navWired && navEl) { navWired = true; navEl.addEventListener('mouseenter', () => clearTimeout(navCloseT)); navEl.addEventListener('mouseleave', () => { clearTimeout(navCloseT); navCloseT = setTimeout(navCloseHovered, 450); }); }
  const canHover = window.matchMedia && window.matchMedia('(hover: hover) and (pointer: fine)').matches;
  document.querySelectorAll('#nav details.nav-g').forEach(d => {
    const g = d.dataset.g;
    d.querySelector('summary').addEventListener('click', e => { e.preventDefault(); const o = navOpen(); o[g] = !(o[g] === true || (!canHover && d.open)); if (!o[g]) navHover.delete(g); d.open = o[g]; try { localStorage.setItem('porchside-nav2', JSON.stringify(o)); } catch (x) {} });
    if (canHover) {
      d.addEventListener('mouseenter', () => { clearTimeout(navCloseT); if (!d.open) { navHover.add(g); d.open = true; } });
    }
  });
  const moreOn = !NAV_MOBILE.includes(route);
  $('#bottom').innerHTML = NAV_MOBILE.map(k => `<a class="nav-i${route === k ? ' on' : ''}" href="#/${k}">${ico(k)}<span>${SHORT[k] || labels[k]}</span></a>`).join('') + `<button class="nav-i${moreOn ? ' on' : ''}" data-act="nav-more">${ico('more')}<span>${moreOn && labels[route] ? (SHORT[route] || labels[route]) : 'More'}</span></button>`;
};
document.addEventListener('click', e => {
  if (!e.target.closest('[data-act="nav-more"]')) return;
  const labels = Object.fromEntries(NAV);
  const m = modal(`<h2>Go to</h2>${NAV_GROUPS.filter(([, keys]) => keys.some(k => !NAV_MOBILE.includes(k))).map(([g, keys]) => `${g ? `<h3>${g}</h3>` : ''}<div class="navsheet">${keys.filter(k => labels[k] && !NAV_MOBILE.includes(k)).map(k => `<a class="nav-i${route === k ? ' on' : ''}" href="#/${k}">${ico(k)}<span>${labels[k]}</span></a>`).join('')}</div>`).join('')}<div class="mf"><button class="btn ghost" data-x>Close</button></div>`);
  m.querySelector('[data-x]').onclick = closeModal; m.querySelectorAll('a').forEach(a => a.addEventListener('click', () => closeModal()));
});
