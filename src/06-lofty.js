/* ============================================================
   Lofty mirror: pulls what your Lofty leads do (saved homes, searches,
   home-value and showing requests, your logged calls/texts/emails,
   pipeline moves) from your private relay and files it on the right person.
   The relay address and password live only in this browser.
   ============================================================ */
/* The relay link belongs to one Porchside account: it's stored under that account's id and removed at sign-out,
   so another account on the same browser never sees or uses it. */
const relayKey = () => (typeof me !== 'undefined' && me ? 'porchside-relay:' + me.id : 'porchside-relay');
const RELAY_DEFAULT = '';
function relayCfg() {
  try {
    /* One-time move of a link saved before accounts existed: only into the account that owns this browser's data */
    if (typeof me !== 'undefined' && me && !localStorage.getItem(relayKey()) && localStorage.getItem('porchside-relay') && localStorage.getItem(KEY + '-owner') === me.id) {
      localStorage.setItem(relayKey(), localStorage.getItem('porchside-relay')); localStorage.removeItem('porchside-relay');
    }
    return JSON.parse(localStorage.getItem(relayKey())) || {};
  } catch (e) { return {}; }
}
function setRelayCfg(c) { try { localStorage.setItem(relayKey(), JSON.stringify(c)); } catch (e) {} }
/* With accounts on, Lofty activity is only collected for a signed-in account, never into a signed-out browser */
const relayOn = () => { if (typeof cloudOn === 'function' && cloudOn() && !(typeof me !== 'undefined' && me)) return false; const c = relayCfg(); return !!(c.url && c.pw); };

Object.assign(ACT_KINDS, { lopen: 'Opened a Lofty email', lsave: 'Saved a home in Lofty', lsearch: 'Searched homes in Lofty', lview: 'Looked at homes in Lofty', lrequest: 'Asked for something in Lofty', lappt: 'Lofty appointment', lstage: 'Lofty stage change' });
['lopen', 'lsave', 'lsearch', 'lview', 'lrequest', 'lappt', 'lstage'].forEach(k => NOT_TOUCH.add(k));
const LOFTY_SIGNAL = new Set(['lrequest', 'lsave']);

async function relayFetch(path, opts = {}) {
  const c = relayCfg(); if (!c.url || !c.pw) throw new Error('Not connected');
  const r = await fetch(c.url.replace(/\/+$/, '') + path, { ...opts, headers: { 'Authorization': 'Bearer ' + c.pw, 'Content-Type': 'application/json' } });
  const body = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(body.error || ('Relay answered ' + r.status));
  return body;
}

/* ---------- matching a Lofty lead to someone in your sphere ---------- */
const digits10 = s => String(s || '').replace(/\D/g, '').slice(-10);
function matchLead(ev) {
  const L = ev.lead || {}; const lid = String(ev.leadId || L.id || '');
  let c = lid && S.contacts.find(x => String(x.loftyId || '') === lid);
  if (!c) { const em = (L.emails || []).map(e => e.toLowerCase()); if (em.length) c = S.contacts.find(x => x.email && em.includes(String(x.email).toLowerCase())); }
  if (!c) { const ph = (L.phones || []).map(digits10).filter(p => p.length === 10); if (ph.length) c = S.contacts.find(x => [x.phone, x.phone2].some(p => p && ph.includes(digits10(p)))); }
  if (!c && (L.first || L.last)) { const f = (L.first || '').toLowerCase().trim(), l = (L.last || '').toLowerCase().trim(); const hits = S.contacts.filter(x => (x.first || '').toLowerCase().trim() === f && (x.last || '').toLowerCase().trim() === l); if (hits.length === 1) c = hits[0]; }
  if (c && lid && !c.loftyId) c.loftyId = lid;
  return c || null;
}
const leadName = ev => { const L = ev.lead || {}; return [L.first, L.last].filter(Boolean).join(' ') || L.name || ('Lofty lead ' + ev.leadId); };

/* ---------- turning a relay event into Porchside activity ---------- */
function siteKind(t) {
  t = String(t || '').toLowerCase();
  if (/favor|save/.test(t)) return 'lsave';
  if (/request|submi|valu|cma|tour|showing|inquir|contact/.test(t)) return 'lrequest';
  if (/search/.test(t)) return 'lsearch';
  return 'lview';
}
function describe(a) {
  const bits = [a.text && a.text !== a.type ? a.text : '', a.address, a.price ? '$' + Number(a.price).toLocaleString() : ''].filter(Boolean);
  return bits.join(' · ').slice(0, 200);
}
function eventToActs(ev) {
  const at = ev.at ? iso(new Date(ev.at)) : today();
  const out = [];
  if (ev.kind === 'site') {
    const acts = ev.activities && ev.activities.length ? ev.activities : [{ type: 'Activity' }];
    for (const a of acts) out.push({ kind: siteKind(a.type), note: describe(a) || String(a.type || ''), link: a.link || '', at: a.created ? iso(new Date(a.created)) : at });
  } else if (['call', 'email', 'text'].includes(ev.kind)) {
    histWanted = true; /* calls, texts and emails come in through Lofty's history, below */
  } else if (ev.kind === 'appointment') out.push({ kind: 'lappt', note: 'Appointment in Lofty', at });
  else if (ev.kind === 'pipeline') { const ch = ev.change || {}; out.push({ kind: 'lstage', note: [ch.oldstage, ch.newstage].filter(Boolean).join(' → ') || 'Stage changed', at, stage: ch.newstage }); }
  return out;
}

function applyEvents(events) {
  S.loftySeen = S.loftySeen || []; S.loftyNew = S.loftyNew || []; S.loftyFeed = S.loftyFeed || [];
  const seen = new Set(S.loftySeen); let filed = 0, waiting = 0;
  for (const ev of events) {
    if (seen.has(ev.id)) continue; seen.add(ev.id); S.loftySeen.push(ev.id);
    const c = matchLead(ev);
    if (ev.kind === 'lead') {
      if (!c && ev.action === 'createdLead' && !S.loftyNew.some(x => String(x.leadId) === String(ev.leadId))) { S.loftyNew.unshift({ leadId: ev.leadId, name: leadName(ev), email: (ev.lead && ev.lead.emails || [])[0] || '', phone: (ev.lead && ev.lead.phones || [])[0] || '', at: today() }); waiting++; }
      continue;
    }
    for (const x of eventToActs(ev)) {
      if (!c) { S.loftyFeed.unshift({ id: uid(), leadId: ev.leadId, name: leadName(ev), kind: x.kind, note: x.note, at: x.at, matched: false }); waiting++; continue; }
      const a = { id: uid(), at: x.at, ts: ev.at || Date.now(), type: 'contact', tid: c.id, kind: x.kind, outcome: x.outcome || '', note: x.note || '', src: 'lofty', link: x.link || '' };
      S.acts.unshift(a); filed++;
      if (!NOT_TOUCH.has(x.kind) && (!c.lastTouch || c.lastTouch < x.at)) c.lastTouch = x.at;
      if (['lsave', 'lsearch', 'lview', 'lrequest'].includes(x.kind)) c.engaged = today();
      if (x.stage) c.loftyStage = x.stage;
      /* Lofty activity, an appointment or a stage change is a sign of life for a paused contact */
      if (c.paused && ['lsave', 'lsearch', 'lview', 'lrequest', 'lappt', 'lstage'].includes(x.kind)) wakeContact(c, (ACT_KINDS[x.kind] || 'Lofty activity') + (x.note ? ': ' + x.note : ''));
      if (LOFTY_SIGNAL.has(x.kind)) S.loftyFeed.unshift({ id: uid(), cid: c.id, leadId: ev.leadId, name: fullName(c), kind: x.kind, note: x.note, at: x.at, matched: true });
    }
  }
  S.loftySeen = S.loftySeen.slice(-3000); S.loftyFeed = S.loftyFeed.slice(0, 150); S.loftyNew = S.loftyNew.slice(0, 150);
  S.acts.sort((a, b) => (b.ts || 0) - (a.ts || 0));
  bumpRhythm(); save();
  return { filed, waiting };
}

/* ---------- Lofty's real communication history ----------
   Every call, text and email Lofty actually sent or received (automated and manual), pulled from your linked
   Lofty account. Sent emails, texts and calls count as touches. Opens are engagement, not touches. Anything the
   person sent you is a conversation. Each item is stored once, keyed by Lofty's own id. */
let histWanted = false;
const HIST_EVERY = 30 * 60 * 1000, YEAR = 365 * 864e5, WINDOW = 89 * 864e5;
const loftyTime = s => { if (!s) return null; const d = new Date(String(s).replace(/GMT$/, 'Z').replace(' ', 'T')); return isNaN(d) ? null : d; };
function histToAct(x) {
  const ev = String(x.event || '').toLowerCase(), dir = String(x.direction || '').toLowerCase(), auto = /auto/i.test(x.type || '');
  const inbound = dir === 'inbound', how = auto ? 'automated' : /logged/i.test(x.type || '') ? 'logged' : 'sent';
  if (/bounce/.test(ev)) return null;
  if (/open/.test(ev)) return { kind: 'lopen', outcome: '', note: 'Opened an email from Lofty' };
  if (/email/.test(ev)) return inbound ? { kind: 'email', outcome: 'conv', note: 'Emailed you (Lofty)' } : { kind: 'email', outcome: 'sent', note: `Email from Lofty (${how})` };
  if (/text|sms/.test(ev)) return inbound ? { kind: 'text', outcome: 'conv', note: 'Texted you (Lofty)' } : { kind: 'text', outcome: 'sent', note: `Text from Lofty (${how})` };
  if (/call/.test(ev)) {
    const o = String(x.outcome || '').toLowerCase();
    const outcome = inbound || /talk|connect|answer(ed)?$/.test(o) && !/no answer/.test(o) ? 'conv' : /voice|vm/.test(o) ? 'vm' : /no answer|no-answer|busy|missed/.test(o) ? 'noans' : '';
    return { kind: 'call', outcome, note: inbound ? 'Called you (Lofty)' : `Call in Lofty (${how})${x.outcome ? ': ' + x.outcome : ''}` };
  }
  return null;
}
async function matchLoftyLeads(ids) {
  S.loftyLeadMap = S.loftyLeadMap || {};
  const todo = ids.filter(id => !(id in S.loftyLeadMap) && !S.contacts.some(c => String(c.loftyId || '') === id));
  for (let i = 0; i < todo.length; i += 25) {
    const r = await relayFetch('/api/leads?ids=' + todo.slice(i, i + 25).join(','));
    for (const L of r.leads || []) { const c = L.missing ? null : matchLead({ leadId: L.id, lead: L }); S.loftyLeadMap[L.id] = c ? c.id : ''; }
  }
}
async function syncLoftyHistory(force) {
  if (!relayOn()) return { added: 0 };
  S.loftyHist = S.loftyHist || {};
  const now = Date.now();
  if (!force && !histWanted && S.loftyHist.checked && now - S.loftyHist.checked < HIST_EVERY) return { added: 0 };
  histWanted = false;
  /* First time: drop touches the old webhook path created, so this history is the single source */
  if (!S.loftyHist.syncedTo) S.acts = S.acts.filter(a => !(a.src === 'lofty' && ['call', 'email', 'text'].includes(a.kind) && !a.lcid));
  let from = S.loftyHist.syncedTo ? S.loftyHist.syncedTo - 2 * 864e5 : now - YEAR;
  const seen = new Set(S.acts.filter(a => a.lcid).map(a => a.lcid));
  const items = [];
  while (from < now) {
    const to = Math.min(from + WINDOW, now); let cursor = null, pages = 0;
    do {
      const r = await relayFetch(`/api/history?start=${from}&end=${to}${cursor ? '&cursor=' + encodeURIComponent(cursor) : ''}`);
      (r.items || []).forEach(x => items.push(x)); cursor = r.hasMore ? r.nextCursor : null; pages++;
    } while (cursor && pages < 50);
    from = to + 1;
  }
  const leadIds = [...new Set(items.map(x => x.leadId).filter(Boolean))];
  await matchLoftyLeads(leadIds);
  const byLead = id => S.contacts.find(c => String(c.loftyId || '') === id) || (S.loftyLeadMap[id] ? byId('contacts', S.loftyLeadMap[id]) : null);
  let added = 0; const touched = new Set();
  for (const x of items) {
    if (seen.has(x.id)) continue; seen.add(x.id);
    const c = x.leadId && byLead(x.leadId); if (!c || (!TIERS.includes(c.tier) && !c.handoff)) continue;
    if (!c.loftyId) c.loftyId = x.leadId;
    const m = histToAct(x); if (!m) continue;
    const d = loftyTime(x.time) || new Date(); const at = iso(d);
    S.acts.push({ id: uid(), at, ts: +d, type: 'contact', tid: c.id, kind: m.kind, outcome: m.outcome, note: m.note, src: 'lofty', lcid: x.id });
    added++; touched.add(c.id);
    if (m.kind === 'lopen' && (!c.engaged || c.engaged < at)) c.engaged = at;
    if (!NOT_TOUCH.has(m.kind) && (!c.lastTouch || c.lastTouch < at)) c.lastTouch = at;
    /* Opening an email or writing back is a sign of life for a paused contact */
    if (c.paused && (m.kind === 'lopen' || m.outcome === 'conv') && at >= c.paused.since) wakeContact(c, m.note);
  }
  S.loftyHist.syncedTo = now; S.loftyHist.checked = now;
  S.loftyHist.last = { at: now, items: items.length, added, people: touched.size, leads: leadIds.length };
  if (added) { S.acts.sort((a, b) => (b.ts || 0) - (a.ts || 0)); bumpRhythm(); }
  save();
  return { added };
}

/* ---------- Import contacts from Lofty: people and their most recent note, nothing else ---------- */
const normName = s => String(s || '').toLowerCase().replace(/[^a-z]/g, '');
async function fetchLoftyContacts(progress) {
  const all = []; let offset = 0, total = null;
  for (let guard = 0; guard < 200; guard++) {
    const r = await relayFetch('/api/contacts?offset=' + offset); const page = r.leads || [];
    all.push(...page); if (total == null && r.total != null) total = r.total;
    if (progress) progress(`Reading Lofty contacts… ${all.length}${total ? ' of ' + total : ''}`);
    if (page.length < 100 || (total != null && all.length >= total)) break; offset += 100;
  }
  /* Lofty's list only returns leads you own personally. Add every lead your Lofty account has actually
     emailed, texted or called in the past year (known from the history sync), looked up one by one. */
  if (!S.loftyLeadMap || !Object.keys(S.loftyLeadMap).length) { if (progress) progress('Reading your Lofty history to find everyone you\'ve been in touch with…'); await syncLoftyHistory(true); }
  const have = new Set(all.map(l => l.id));
  S.loftyGone = S.loftyGone || {}; /* leads Lofty has deleted (in its trash): skipped from now on */
  const more = [...new Set([...Object.keys(S.loftyLeadMap || {}), ...S.contacts.map(c => String(c.loftyId || '')).filter(Boolean)])].filter(id => !have.has(id) && !S.loftyGone[id]);
  for (let i = 0; i < more.length; i += 25) {
    const r = await relayFetch('/api/leads?ids=' + more.slice(i, i + 25).join(','));
    (r.leads || []).filter(l => l.missing).forEach(l => { S.loftyGone[l.id] = 1; });
    (r.leads || []).filter(l => !l.missing).forEach(l => all.push({ id: String(l.id), first: l.first || (l.name || '').split(' ')[0] || '', last: l.last || (l.name || '').split(' ').slice(1).join(' '), emails: l.emails || [], phones: l.phones || [], source: '', stage: l.stage || '', tags: l.tags || [] }));
    if (progress) progress(`Reading Lofty contacts… ${all.length}`);
  }
  return all;
}
function planLoftyImport(leads) {
  const plan = { match: [], add: [], skip: 0 };
  const byName = new Map(); S.contacts.forEach(c => { const k = normName(c.first) + '|' + normName(c.last); byName.set(k, byName.has(k) ? null : c); });
  for (const L of leads) {
    if (!L.first && !L.last && !(L.emails || []).length) { plan.skip++; continue; }
    let c = S.contacts.find(x => String(x.loftyId || '') === L.id);
    if (!c && L.emails.length) c = S.contacts.find(x => x.email && L.emails.map(e => e.toLowerCase()).includes(String(x.email).toLowerCase()));
    if (!c && L.phones.length) c = S.contacts.find(x => [x.phone, x.phone2].some(p => p && L.phones.map(digits10).includes(digits10(p))));
    if (!c) c = byName.get(normName(L.first) + '|' + normName(L.last)) || null;
    (c ? plan.match : plan.add).push({ L, c });
  }
  return plan;
}
async function runLoftyImport(plan, progress) {
  const ids = [...plan.match, ...plan.add].map(x => x.L.id); const notes = {};
  for (let i = 0; i < ids.length; i += 10) {
    const r = await relayFetch('/api/notes?ids=' + ids.slice(i, i + 10).join(','));
    (r.notes || []).forEach(n => { if (n.text) notes[n.leadId] = n; });
    if (progress) progress(`Reading the latest note on each… ${Math.min(i + 10, ids.length)} of ${ids.length}`);
  }
  const note = id => notes[id] ? { text: notes[id].text, at: notes[id].at ? iso(new Date(notes[id].at)) : '', by: notes[id].by || '' } : null;
  let filled = 0, added = 0, withNotes = 0;
  for (const { L, c } of plan.match) {
    c.loftyId = L.id;
    if (!c.email && L.emails[0]) { c.email = L.emails[0]; filled++; }
    if (!c.phone && L.phones[0]) c.phone = typeof normPhone === 'function' ? normPhone(L.phones[0]) : L.phones[0];
    const n = note(L.id); if (n) { c.loftyNote = n; withNotes++; }
  }
  for (const { L } of plan.add) {
    const n = note(L.id); if (n) withNotes++;
    S.contacts.push({ id: uid(), first: L.first || '', last: L.last || '', phone: L.phones[0] ? (typeof normPhone === 'function' ? normPhone(L.phones[0]) : L.phones[0]) : '', email: L.emails[0] || '', address: '', birthday: '',
      tags: '', tier: '', source: 'Lofty', loftyId: L.id, loftyNote: n || undefined, lastTouch: '', created: today(), lat: null, lng: null });
    added++;
  }
  S.loftyImport = { at: today(), added, matched: plan.match.length, withNotes };
  bumpRhythm(); save();
  return { added, matched: plan.match.length, filled, withNotes };
}
async function loftyImportFlow() {
  const m = modal(`<h2>Import contacts from Lofty</h2><p class="muted" id="li-msg">Reading your Lofty contacts…</p><div class="mf"><button class="btn" data-x>Cancel</button></div>`);
  m.querySelector('[data-x]').onclick = closeModal;
  const say = t => { const el = $('#li-msg'); if (el) el.textContent = t; };
  try {
    const leads = await fetchLoftyContacts(say); if (!$('#modal')) return;
    const plan = planLoftyImport(leads);
    m.innerHTML = `<h2>Import contacts from Lofty</h2>
    <p>Lofty has <b>${leads.length.toLocaleString()}</b> contacts.</p>
    <ul class="small" style="margin:8px 0 12px;padding-left:18px;line-height:1.7">
      <li><b>${plan.match.length.toLocaleString()}</b> are already in your sphere. Porchside links them to Lofty, fills in a missing email or phone, and saves their most recent Lofty note.</li>
      <li><b>${plan.add.length.toLocaleString()}</b> are new. They're added with no tier and source "Lofty", with their most recent note, so nothing comes due for them until you tier them.</li>
      ${plan.skip ? `<li>${plan.skip} have no name or email and are skipped.</li>` : ''}
    </ul>
    <p class="small muted">Only contact details and the latest note are brought over. No emails, texts, calls or other Lofty activity.</p>
    <div class="mf"><button class="btn" data-x>Cancel</button><button class="btn pri" data-y>Import ${(plan.match.length + plan.add.length).toLocaleString()} contacts</button></div>`;
    m.querySelector('[data-x]').onclick = closeModal;
    m.querySelector('[data-y]').onclick = async () => {
      m.innerHTML = `<h2>Importing from Lofty</h2><p class="muted" id="li-msg">Starting…</p>`;
      try {
        const r = await runLoftyImport(plan, say);
        m.innerHTML = `<h2>Import finished</h2><p>${r.matched.toLocaleString()} linked to people already in your sphere${r.filled ? ` (${r.filled} got an email address)` : ''}, ${r.added.toLocaleString()} added as new contacts with no tier. ${r.withNotes.toLocaleString()} came with a Lofty note.</p><div class="mf"><button class="btn" data-x>Done</button><button class="btn pri" data-go>See the new contacts</button></div>`;
        m.querySelector('[data-x]').onclick = () => { closeModal(); rerender(); };
        m.querySelector('[data-go]').onclick = () => { closeModal(); soiUI.tier = 'lofty'; go('soi'); };
      } catch (e) { m.innerHTML = `<h2>The import stopped</h2><p class="muted">${esc(e.message)}. Nothing was half-saved; try again.</p><div class="mf"><button class="btn" data-x>Close</button></div>`; m.querySelector('[data-x]').onclick = closeModal; }
    };
  } catch (e) { say('Lofty: ' + e.message); }
}

let relayBusy = false, relayLast = null, relayErr = '';
async function pullLofty(manual) {
  if (!relayOn() || relayBusy) return; relayBusy = true;
  try {
    let total = { filed: 0, waiting: 0 }, rounds = 0, more = true;
    while (more && rounds < 5) {
      const r = await relayFetch('/api/events'); const evs = r.events || [];
      if (!evs.length) break;
      const res = applyEvents(evs); total.filed += res.filed; total.waiting += res.waiting;
      await relayFetch('/api/events', { method: 'POST', body: JSON.stringify({ paths: evs.map(e => e._path) }) });
      more = r.more; rounds++;
    }
    const h = await syncLoftyHistory(manual); total.filed += h.added;
    if (typeof checkHandoffTasks === 'function') await checkHandoffTasks(manual);
    relayLast = new Date(); relayErr = '';
    const c = relayCfg(); c.last = relayLast.toISOString(); setRelayCfg(c);
    if (total.filed || total.waiting) { toast(`From Lofty: ${total.filed} filed${total.waiting ? `, ${total.waiting} need a match` : ''}`); rerender(); renderNav(); }
    else if (manual) toast('Nothing new from Lofty');
  } catch (e) { relayErr = e.message; if (manual) toast('Lofty: ' + e.message); }
  finally { relayBusy = false; }
}

/* ---------- Settings card ---------- */
function loftyRelayCard() {
  const c = relayCfg();
  return `<div class="card" id="lofty-connect"><h3>Mirror Lofty activity</h3>
  <p class="small muted">When your Lofty leads save a home, search, ask for a home value or a showing, or when you log a call, text or email in Lofty, it shows up here on the right person. Your private relay holds each item until Porchside collects it, then deletes it.</p>
  ${relayOn() ? `<div class="callout good" style="margin:10px 0"><b>Connected</b> <span class="small muted">${c.last ? 'Last checked ' + new Date(c.last).toLocaleString() : 'Not checked yet'}${relayErr ? ' · ' + esc(relayErr) : ''}</span>${S.loftyHist && S.loftyHist.last ? `<div class="small muted" style="margin-top:4px">Lofty history: ${S.acts.filter(a => a.lcid).length.toLocaleString()} calls, texts, emails and opens on ${new Set(S.acts.filter(a => a.lcid).map(a => a.tid)).size.toLocaleString()} people in your sphere. Leads in Lofty who aren't in your sphere are left out.</div>` : ''}</div>
  <div class="inline"><button class="btn pri" data-act="lr-pull">Check Lofty now</button><button class="btn" data-act="lr-import">Import contacts from Lofty</button><button class="btn" data-act="lr-status">Relay status</button><button class="btn" data-act="lr-connect">Reconnect webhooks</button><button class="btn ghost" data-act="lr-forget">Disconnect this browser</button></div><div id="lr-out" class="small muted" style="margin-top:8px"></div>`
  : `<div class="grid2" style="margin-top:8px"><label class="f"><span>Relay address</span><input id="lr-url" value="${esc(c.url || RELAY_DEFAULT)}" placeholder="https://your-relay.vercel.app"></label><label class="f"><span>Porchside password</span><input id="lr-pw" type="password" autocomplete="current-password" placeholder="The one you set in Vercel"></label></div>
  <div class="inline" style="margin-top:8px"><button class="btn pri" data-act="lr-connect">Connect Lofty</button></div><div id="lr-out" class="small muted" style="margin-top:8px"></div>`}</div>`;
}

/* ---------- Today: what Lofty saw ---------- */
function loftyTodaySection() {
  const feed = (S.loftyFeed || []).filter(x => !x.done);
  const fresh = (S.loftyNew || []).filter(x => !x.done);
  if (!feed.length && !fresh.length) return '';
  const signals = feed.filter(x => x.matched).slice(0, 10), loose = feed.filter(x => !x.matched).slice(0, 10);
  return `<h2 id="from-lofty">From Lofty</h2><ul class="rows">
  ${signals.map(x => { const c = byId('contacts', x.cid); return c ? `<li class="row${x.kind === 'lrequest' ? ' sev-3' : ''}"><span class="tier ${tierCls(c.tier)}">${c.tier || '—'}</span><div class="row-main"><div class="row-t">${esc(fullName(c))} · ${esc(ACT_KINDS[x.kind])}</div><div class="row-s">${esc(x.note || '')} <span class="muted">${niceDate(x.at)}</span>${x.kind === 'lrequest' ? ' · Could be a hand-raise: call while it\'s fresh' : ' · A good reason for a personal video'}</div></div><div class="row-act">${x.kind === 'lrequest' ? `<button class="btn sm pri" data-act="hand-raise" data-id="${c.id}">Log hand-raise</button>` : `<button class="btn sm" data-act="log-now" data-id="${c.id}" data-kind="video">Sent a video</button>`}<button class="btn sm" data-act="open-contact" data-id="${c.id}">Open</button><button class="btn sm ghost" data-act="lr-done" data-id="${x.id}">Dismiss</button></div></li>` : ''; }).join('')}
  ${loose.map(x => `<li class="row"><span class="tier t0">?</span><div class="row-main"><div class="row-t">${esc(x.name)} · ${esc(ACT_KINDS[x.kind] || x.kind)}</div><div class="row-s">${esc(x.note || '')} · Not matched to anyone in your sphere</div></div><div class="row-act"><button class="btn sm" data-act="lr-match" data-id="${x.id}">Match to a contact</button><button class="btn sm ghost" data-act="lr-done" data-id="${x.id}">Dismiss</button></div></li>`).join('')}
  ${fresh.slice(0, 8).map(x => `<li class="row"><span class="tier t0">New</span><div class="row-main"><div class="row-t">${esc(x.name)}</div><div class="row-s">New lead in Lofty, not in your sphere${x.email ? ' · ' + esc(x.email) : ''}</div></div><div class="row-act"><button class="btn sm" data-act="lr-add" data-id="${esc(String(x.leadId))}">Add to sphere</button><button class="btn sm" data-act="lr-match-new" data-id="${esc(String(x.leadId))}">Already here</button><button class="btn sm ghost" data-act="lr-new-done" data-id="${esc(String(x.leadId))}">Ignore</button></div></li>`).join('')}
  </ul>`;
}

function matchPicker(title, onPick) {
  const b = modal(`<h2>${esc(title)}</h2><p class="muted">Who is this in your sphere? Porchside remembers the match for next time.</p><label class="f"><span>Search by name</span><input id="lr-q" placeholder="Start typing a name" autocomplete="off"></label><ul class="rows" id="lr-hits" style="max-height:300px;overflow:auto"></ul><div class="mf"><button class="btn" data-x>Cancel</button></div>`);
  const q = b.querySelector('#lr-q'), hits = b.querySelector('#lr-hits');
  const draw = () => { const t = q.value.toLowerCase().trim(); const list = t.length < 2 ? [] : S.contacts.filter(c => fullName(c).toLowerCase().includes(t)).slice(0, 12); hits.innerHTML = list.map(c => `<li class="row"><span class="tier ${tierCls(c.tier)}">${c.tier || '—'}</span><div class="row-main"><div class="row-t">${esc(fullName(c))}</div><div class="row-s">${esc(c.email || c.phone || c.source || '')}</div></div><div class="row-act"><button class="btn sm pri" data-pick="${c.id}">This is them</button></div></li>`).join('') || (t.length >= 2 ? '<p class="empty">No one by that name</p>' : ''); };
  q.oninput = draw; setTimeout(() => q.focus(), 50);
  hits.onclick = e => { const p = e.target.closest('[data-pick]'); if (!p) return; onPick(byId('contacts', p.dataset.pick)); closeModal(); };
}

document.addEventListener('click', async e => {
  const a = e.target.closest('[data-act^="lr-"]'); if (!a) return;
  const d = a.dataset, out = $('#lr-out');
  switch (d.act) {
    case 'lr-connect': {
      const url = ($('#lr-url') ? $('#lr-url').value : relayCfg().url || '').trim(), pw = $('#lr-pw') ? $('#lr-pw').value : relayCfg().pw;
      if (!/^https:\/\//.test(url)) { toast('The relay address starts with https://'); break; }
      if (!pw || pw.length < 8) { toast('Enter the Porchside password you set in Vercel'); break; }
      setRelayCfg({ ...relayCfg(), url, pw }); if (out) out.textContent = 'Connecting your Lofty webhooks…'; a.disabled = true;
      try {
        const r = await relayFetch('/api/setup', { method: 'POST' });
        toast(`Lofty connected: ${r.created.length} activity feeds on`); rerender();
        const o = $('#lr-out'); if (o) o.textContent = r.errors.length ? 'Some feeds didn\'t connect: ' + r.errors.join('; ') : 'Lofty will now send activity as it happens.';
        pullLofty();
      } catch (err) { if (!$('#lr-pw') || /password/i.test(err.message)) setRelayCfg({ url }); if (out) out.textContent = err.message; toast('Lofty: ' + err.message); rerender(); }
      finally { a.disabled = false; }
      break;
    }
    case 'lr-status': { if (out) out.textContent = 'Checking…'; try { const r = await relayFetch('/api/setup'); if (out) out.innerHTML = `Lofty key ${r.keyWorks ? 'works' : 'is not working' + (r.error ? ' (' + esc(r.error) + ')' : '')} · ${(r.subscriptions || []).length} activity feeds on · ${r.waiting} items waiting${r.last ? ' · last item ' + new Date(r.last.at).toLocaleString() : ''}`; } catch (err) { if (out) out.textContent = err.message; } break; }
    case 'lr-pull': pullLofty(true); break;
    case 'lr-import': loftyImportFlow(); break;
    case 'lr-forget': confirmBox('Stop collecting Lofty activity in this browser? The relay keeps holding new items until you connect again.', 'Disconnect', () => { setRelayCfg({ url: relayCfg().url }); toast('Disconnected'); rerender(); }); break;
    case 'lr-done': { const x = (S.loftyFeed || []).find(y => y.id === d.id); if (x) x.done = true; save(); rerender(); break; }
    case 'lr-new-done': { const x = (S.loftyNew || []).find(y => String(y.leadId) === d.id); if (x) x.done = true; save(); rerender(); break; }
    case 'lr-match': { const x = (S.loftyFeed || []).find(y => y.id === d.id); if (!x) break; matchPicker(`Match ${x.name}`, c => {
        c.loftyId = String(x.leadId); (S.loftyFeed || []).filter(y => !y.matched && String(y.leadId) === String(x.leadId)).forEach(y => { S.acts.unshift({ id: uid(), at: y.at, ts: Date.now(), type: 'contact', tid: c.id, kind: y.kind, outcome: '', note: y.note || '', src: 'lofty' }); y.done = true; if (LOFTY_SIGNAL.has(y.kind)) S.loftyFeed.unshift({ id: uid(), cid: c.id, leadId: y.leadId, name: fullName(c), kind: y.kind, note: y.note, at: y.at, matched: true }); });
        c.engaged = today(); bumpRhythm(); save(); toast(`Matched to ${fullName(c)}`); rerender(); }); break; }
    case 'lr-match-new': { const x = (S.loftyNew || []).find(y => String(y.leadId) === d.id); if (!x) break; matchPicker(`Match ${x.name}`, c => { c.loftyId = String(x.leadId); x.done = true; save(); toast(`Matched to ${fullName(c)}`); rerender(); }); break; }
    case 'lr-add': { const x = (S.loftyNew || []).find(y => String(y.leadId) === d.id); if (!x) break; const [first, ...rest] = x.name.split(' ');
      const c = { id: uid(), first: first || '', last: rest.join(' '), tier: '3rd+', source: 'Lofty', phone: x.phone || '', email: x.email || '', address: '', birthday: '', tags: '', lastTouch: '', created: today(), lat: null, lng: null, loftyId: String(x.leadId) };
      if (x.phone && typeof normPhone === 'function') c.phone = normPhone(x.phone);
      S.contacts.push(c); x.done = true; bumpRhythm(); save(); toast(`${fullName(c)} added as 3rd+`); openContact(c.id); rerender(); break; }
  }
});

/* Check on open, every 5 minutes while open, and when you come back to the tab */
setTimeout(() => pullLofty(), 1500);
setInterval(() => { if (!document.hidden) pullLofty(); }, 5 * 60 * 1000);
document.addEventListener('visibilitychange', () => { if (!document.hidden && relayCfg().last && Date.now() - new Date(relayCfg().last) > 60 * 1000) pullLofty(); });
