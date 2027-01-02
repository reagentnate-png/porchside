/* ============================================================
   One call list for power hour.
   Everyone worth calling today who has a number, in one list: missed calls
   to try again, new leads, hand-raises, birthdays and anniversaries, then
   the people in your sphere who are due. One tap logs the call and the
   next person moves up. After a missed call, a text is ready for you to
   send and the person comes back two days later.

   Cold numbers (3rd+ tier and expired owners) stay off until the person
   raises a hand: answers a letter, messages you, fills out a form or asks
   in person. A hand-raise puts them at the top with the date and how they
   asked, and covers calls for three months. Log a new one to renew it.
   ============================================================ */
const CL_GOAL = 35, CL_SHOW = 10, CL_RETRY_DAYS = 2, CL_MAX_MISSES = 3, DNC_DAYS = 31;
const CL_MISS = ['noans', 'vm'], CL_TALK = ['conv', 'appt', 'attended'];
const clBad = (x, p) => Array.isArray(x.badPhones) && x.badPhones.includes(phoneKey(p));
/* People you know, and sellers who asked you to reach out from your goals page */
const clKnown = (type, x) => type === 'contact' ? x.tier === '1st' || x.tier === '2nd' : x.source === 'Goals page';
const dncFresh = (x, p) => !!(x.dncCheck && x.dncCheck.ok && x.dncCheck.ok[phoneKey(p)] && daysBetween(x.dncCheck.ok[phoneKey(p)], today()) <= DNC_DAYS);
const dncHit = (x, p) => !!(x.dncCheck && x.dncCheck.hit && x.dncCheck.hit[phoneKey(p)]);
/* A number that came from a paid lookup needs one clear check first, even for people you know */
const clLooked = (x, p) => Array.isArray(x.lookupPhones) && x.lookupPhones.includes(phoneKey(p));
const clLookOk = (x, p) => !clLooked(x, p) || (!dncHit(x, p) && !!(x.dncCheck && x.dncCheck.ok && x.dncCheck.ok[phoneKey(p)]));
/* A hand-raise in the last three months, newest first: when and how they asked */
const HR_DAYS = 90, HR_HOW = ['Answered your letter', 'Called or texted you', 'Messaged or commented on social', 'Filled out a form', 'Asked in person'];
function raisedHand(type, x) {
  const got = []; if (x.raised && x.raised.at) got.push(x.raised);
  if (type === 'contact' && ['pending', 'sent'].includes(x.handoff) && x.handoffAt) got.push({ at: x.handoffAt, how: 'Raised a hand' + (handoffPaths(x).length ? ' as a ' + handoffPaths(x).map(p => PATHS[p].toLowerCase()).join(' and ') : '') });
  return got.filter(r => r.at <= today() && daysBetween(r.at, today()) <= HR_DAYS).sort((a, b) => String(b.at).localeCompare(String(a.at)))[0] || null;
}
/* May this number have a Call or Text button? Expired owners need a hand-raise; anyone else only has to be off the lists */
const clMay = (type, x, p) => raisedHand(type, x) ? true : clKnown(type, x) ? clLookOk(x, p) : (type === 'expired' ? dncFresh(x, p) && !dncHit(x, p) : !dncHit(x, p) || clInbound().has(x.id));
const okPhones = (type, x) => allPhones(x).filter(p => clMay(type, x, p));
const dncWhy = (x, p) => dncHit(x, p) ? 'on a Do Not Call list, letter or door only' : clLooked(x, p) && (x.tier === '1st' || x.tier === '2nd') ? 'waiting on a Do Not Call check' : 'no calls until they raise a hand';
const heldPhones = (type, x) => allPhones(x).filter(p => !clMay(type, x, p)).map(p => `<span class="small ${dncHit(x, p) ? 'crit-t' : 'muted'}">${esc(p)}: ${dncWhy(x, p)}</span>`).join('');
const clSelf = p => phoneKey(p) === phoneKey(S.settings.phone);
/* Could be called at all, leaving Do Not Call aside */
function clOpen(type, x) {
  if (!x || x.dnc || x.paused || quietOn(x, 'call')) return false;
  if (type === 'contact') return !isPartner(x);
  return ['new', 'working', 'talked'].includes(x.status);
}
const clInbound = () => new Set(dueSteps().filter(s => s.step.kind === 'call' && s.plan.key === FF_KEY).map(s => s.en.tid));
/* The number to dial, or '' if nobody should be called on it yet */
function clPhone(type, x, inbound) {
  const ps = allPhones(x).filter(p => phoneKey(p).length === 10 && !clBad(x, p) && !clSelf(p));
  if (raisedHand(type, x)) return ps[0] || '';
  if (clKnown(type, x)) return ps.find(p => clLookOk(x, p)) || '';
  if (inbound && inbound.has(x.id)) return ps[0] || '';
  return ps.find(p => dncFresh(x, p) && !dncHit(x, p)) || '';
}
/* What history says about calls to each person: last call, misses in a row, last real conversation */
function clHistory() {
  const acts = S.acts.filter(a => a.type === 'contact' || a.type === 'expired').slice().sort((a, b) => String(a.at).localeCompare(String(b.at)) || (a.ts || 0) - (b.ts || 0));
  const m = new Map();
  for (const a of acts) {
    const h = m.get(a.tid) || { misses: 0, last: '', out: '', talk: '', text: '' }; m.set(a.tid, h);
    if (CL_TALK.includes(a.outcome)) { h.talk = a.at; h.misses = 0; }
    if (a.kind === 'text') h.text = a.at;
    if (a.kind !== 'call') continue;
    h.last = a.at; h.out = a.outcome;
    if (CL_MISS.includes(a.outcome)) { if (!/^Plan: /.test(a.note || '') || a.cl) h.misses++; }
  }
  return m;
}
function callList() {
  const t = today(), H = clHistory(), inbound = clInbound(), out = [], seen = new Set();
  const skip = new Set(S.clSkip && S.clSkip.at === t ? S.clSkip.ids : []);
  const steps = new Map(); dueSteps().filter(s => s.step.kind === 'call').forEach(s => { if (!steps.has(s.en.tid)) steps.set(s.en.tid, s); });
  const add = (type, x, rank, sort, why) => { if (seen.has(x.id)) return; const phone = clPhone(type, x, inbound); if (!phone) return; seen.add(x.id); out.push({ type, x, phone, rank, sort, why, step: steps.get(x.id) }); };
  const scan = (type, x) => {
    if (!clOpen(type, x) || skip.has(x.id)) return;
    const h = H.get(x.id) || { misses: 0, last: '', out: '', talk: '', text: '' };
    if (h.last === t || h.talk === t) return;
    const since = h.last ? daysBetween(h.last, t) : 9999, missed = h.misses > 0 && CL_MISS.includes(h.out);
    if (missed && since < CL_RETRY_DAYS) return;
    const first = type === 'contact' ? TIERS.indexOf(x.tier) + 1 || 9 : 2;
    const rh = raisedHand(type, x);
    if (rh && !(h.talk && h.talk >= rh.at) && !(missed && h.last >= rh.at)) return add(type, x, 0, first, `${rh.how}, ${niceDate(rh.at)}`);
    if (missed && h.misses < CL_MAX_MISSES && since <= 21) return add(type, x, 1, -since, `You tried ${ago(h.last)}${h.out === 'vm' ? ' and left a voicemail' : ', no answer'}`);
    if (missed && h.misses >= CL_MAX_MISSES && since < 30) return;
    const st = steps.get(x.id); if (st) return add(type, x, st.plan.key === FF_KEY ? 0.5 : 2, -st.late, st.plan.key === FF_KEY ? 'New lead' : st.step.title);
    if (type === 'expired') { if (since >= 7) add(type, x, 3, -expScore(x), `${x.address ? esc2(x.address) + ' came off the market' : 'Expired listing'}${x.expDate ? ' ' + ago(x.expDate) : ''}`); return; }
    const nb = nextBirthday(x.birthday), nd = nb ? daysBetween(t, nb) : 99;
    if (nd <= 1 && since > 7) return add(type, x, 4, first, nd === 0 ? 'Birthday today' : 'Birthday tomorrow');
    const na = nextAnniversary(x.closeDate || x.purchaseDate); if (na && daysBetween(t, na) <= 3 && since > 7) return add(type, x, 4, first, 'Home anniversary this week');
    const ev = lifeList(x).find(e => daysBetween(e.at, t) <= 14 && !lifeTouched(x, type, e)); if (ev) return add(type, x, 4, first, (LIFE_EVENTS[ev.kind] || { label: 'Life event' }).label);
    if (clKnown(type, x)) { /* due by their rhythm first; anyone else not talked to in a month (1st tier) or two (2nd) fills the hour */
      const d = bucketDue(x, 'call'), due = d && d <= t, quietFor = h.talk ? daysBetween(h.talk, t) : 9999;
      if (due || quietFor >= (x.tier === '1st' ? 30 : 60)) add(type, x, (due ? 5 : 7) + first / 10, d ? daysBetween(t, d) : 0, h.talk ? `You last talked ${ago(h.talk)}` : 'Catch-up call, none logged yet'); return; }
    if (TIERS.includes(x.tier) && Math.min(since, h.talk ? daysBetween(h.talk, t) : 9999) >= 90) add(type, x, 6, x.tags && isHS(x) ? 0 : 1, isHS(x) ? 'You know them from high school' : h.talk ? `You last talked ${ago(h.talk)}` : 'Say hello, no call logged yet');
  };
  S.contacts.forEach(c => scan('contact', c)); (S.expireds || []).forEach(e => scan('expired', e));
  return out.sort((a, b) => a.rank - b.rank || a.sort - b.sort || nameOf(a).localeCompare(nameOf(b)));
}
const esc2 = s => String(s).split(',')[0];
const nameOf = r => r.type === 'contact' ? fullName(r.x) : (r.x.owner || r.x.address || 'Owner');
/* Calls on this list, so the same call isn't listed again further down Today */
const clCovers = (type, id) => { const x = target(type, id); return !!(x && clOpen(type, x) && clPhone(type, x, clInbound())); };
/* Missed today and not texted yet. Only people in your sphere: Lofty texts new leads, and expired owners get letters */
function clMissed() {
  const t = today(), H = clHistory();
  return S.contacts.filter(c => { const h = H.get(c.id); return h && h.last === t && CL_MISS.includes(h.out) && h.talk !== t && h.text !== t && TIERS.includes(c.tier) && !quietOn(c, 'text') && !(S.clSkip && S.clSkip.at === t && (S.clSkip.texts || []).includes(c.id)) && clOpen('contact', c) && clPhone('contact', c); });
}
const clText = c => `Hey ${c.first}, it's ${String(S.settings.agent || '').split(' ')[0]}, just tried calling you. How have you been?`;
function callListSection() {
  setTimeout(() => dncPull(false), 0);
  const t = today(), list = callList(), missed = clMissed();
  const called = new Set(S.acts.filter(a => a.at === t && a.kind === 'call').map(a => a.tid)).size;
  const talked = new Set(S.acts.filter(a => a.at === t && CL_TALK.includes(a.outcome)).map(a => a.tid)).size;
  const room = Math.max(0, CL_GOAL - called), show = list.slice(0, Math.min(CL_SHOW, room || CL_SHOW));
  const noNum = activeSOI().filter(c => c.tier !== '3rd+' && !c.paused && !allPhones(c).length).length;
  const row = r => { const at = `data-type="${r.type}" data-id="${r.x.id}"`; return `<li class="row">${r.type === 'contact' ? `<span class="tier ${tierCls(r.x.tier)}">${r.x.tier || 'New'}</span>` : '<span class="tag">Expired</span>'}<div class="row-main"><div class="row-t"><button class="namelink" data-act="open-${r.type}" data-id="${r.x.id}">${esc(nameOf(r))}</button></div><div class="row-s">${esc(r.why)} · ${esc(r.phone)}</div></div><div class="row-act"><a class="btn sm pri" href="${telHref(r.phone)}">Call</a><button class="btn sm" data-act="cl-log" data-out="conv" ${at}>Talked</button><button class="btn sm" data-act="cl-log" data-out="noans" ${at}>No answer</button><button class="btn sm" data-act="cl-log" data-out="vm" ${at}>Voicemail</button><button class="btn sm ghost" data-act="cl-log" data-out="bad" ${at} title="Takes this number off the list">Wrong number</button><button class="btn sm ghost" data-act="cl-skip" ${at}>Not today</button></div></li>`; };
  return `<h2 id="calllist">Your call list</h2><p class="small muted" style="margin:-4px 0 8px"><b>${called}</b> called and <b>${talked}</b> talked to today · ${Math.min(list.length, room)} left to call${list.length > show.length ? ` · showing ${show.length}, the next person moves up as you log` : ''}</p>
  ${missed.length ? `<h3>Missed today: send a quick text</h3><ul class="rows">${missed.map(c => `<li class="row"><span class="tier ${tierCls(c.tier)}">${c.tier}</span><div class="row-main"><div class="row-t">${esc(fullName(c))}</div><div class="row-s">"${esc(clText(c))}"</div></div><div class="row-act"><a class="btn sm pri" href="${esc(smsHref(clPhone('contact', c), clText(c)))}" data-act="open-log" data-type="contact" data-id="${c.id}" data-kind="text">Text</a><button class="btn sm ghost" data-act="cl-notext" data-id="${c.id}">Skip</button></div></li>`).join('')}</ul><p class="small muted" style="margin:6px 0 12px">You send each one yourself. They come back on your call list in ${CL_RETRY_DAYS} days.</p>` : ''}
  ${show.length ? `<ul class="rows">${show.map(row).join('')}</ul>` : `<div class="rows"><p class="empty">${called ? 'That is everyone for today. Nice work.' : 'Nobody with a number is due for a call today.'}</p></div>`}
  ${noNum ? `<p class="small" style="margin-top:8px">${noNum ? `${noNum} ${noNum === 1 ? 'person' : 'people'} in your 1st and 2nd tiers ${noNum === 1 ? 'has' : 'have'} no number. <button class="linkb" data-act="enrich-missing">See who</button>` : ''}</p>` : ''}`;
}
/* One call, one entry: if the call is a plan step, the step moves on with it */
function clLog(type, id, outcome) {
  const x = target(type, id); if (!x) return; const r = callList().find(q => q.type === type && q.x.id === id);
  if (outcome === 'bad' && r) { x.badPhones = [...new Set([...(x.badPhones || []), phoneKey(r.phone)])]; logAct(type, id, 'call', 'bad', 'Wrong number: ' + r.phone); save(); toast('Number taken off your call list'); rerender(); return; }
  if (r && r.step) { completeStep(r.step.en, outcome); const a = S.acts.find(q => q.tid === id && q.kind === 'call'); if (a) a.cl = 1; save(); }
  else logAct(type, id, 'call', outcome, '');
  toast(outcome === 'conv' ? 'Logged: talked' : `Logged. Back on your list in ${CL_RETRY_DAYS} days`); rerender();
}

/* ---------- an expired owner raises a hand ---------- */
function hrExpHtml(e) {
  const r = raisedHand('expired', e);
  return r ? `<div class="callout good" style="margin-bottom:12px"><b>${esc(r.how)}, ${niceDate(r.at)}</b><div class="small muted">${allPhones(e).length ? 'On your call list' : 'Add their number to put them on your call list'}. Covers calls until ${niceDate(addDays(r.at, HR_DAYS))}. <button class="linkb" data-act="hr-exp" data-id="${e.id}">Log a new one</button>${e.raised ? ` · <button class="linkb" data-act="hr-undo" data-id="${e.id}">Undo</button>` : ''}</div></div>`
    : `<div class="inline" style="margin-bottom:12px"><button class="btn sm pri" data-act="hr-exp" data-id="${e.id}">They raised a hand</button><span class="small muted">Puts them on your call list.</span></div>`;
}
function hrExpired(id) {
  const e = byId('expireds', id); if (!e) return;
  const m = modal(`<h2>${esc(e.owner || e.address || 'Owner')} raised a hand</h2><p class="muted">How did they ask?</p><div class="logbtns" style="margin:10px 0">${HR_HOW.map((h, i) => `<button class="btn" data-h="${i}">${h}</button>`).join('')}</div><label class="f"><span>When</span><input type="date" id="hrat" value="${today()}" max="${today()}"></label><div class="mf"><button class="btn ghost" data-x>Cancel</button></div>`);
  m.querySelector('[data-x]').onclick = closeModal;
  $$('[data-h]', m).forEach(b => b.onclick = () => {
    const v = m.querySelector('#hrat').value, at = v && v <= today() ? v : today(), how = HR_HOW[+b.dataset.h];
    e.raised = { at, how }; logAct('expired', id, 'handraise', '', how + (at === today() ? '' : ' on ' + niceDate(at)));
    closeModal(); toast(allPhones(e).length ? 'On your call list' : 'Logged. Add their number to call them'); reopenDetail(); rerender();
  });
}

/* ---------- Do Not Call results, when a paid lookup brings them ---------- */
/* Anything not plainly clear counts as on a list. A hit only gives way to a later check. */
function dncPut(results) {
  const by = new Map(results.map(r => [r.key, r])); let ok = 0, hit = 0; const used = new Set();
  const put = x => allPhones(x).forEach(p => {
    const r = by.get(phoneKey(p)); if (!r) return; used.add(r.key);
    const c = x.dncCheck || {}, was = (c.hit || {})[r.key] || '', okd = (c.ok || {})[r.key] || '';
    if (r.on ? (was >= r.day && was) || okd > r.day : was >= r.day || okd >= r.day) return;
    x.dncCheck = c; c.ok = c.ok || {}; c.hit = c.hit || {};
    if (r.on) { c.hit[r.key] = r.day; delete c.ok[r.key]; hit++; } else { c.ok[r.key] = r.day; delete c.hit[r.key]; ok++; }
  });
  S.contacts.forEach(put); (S.expireds || []).forEach(put);
  if (ok || hit) save(); return { ok, hit, unused: results.length - used.size };
}
/* Results loaded for you. Read again on each visit, so numbers you add later pick up theirs */
let dncAt = 0, dncBusy = false;
async function dncPull(force) {
  if (dncBusy || typeof sb === 'undefined' || !sb || typeof me === 'undefined' || !me || !S || S.sample || (!force && Date.now() - dncAt < 2 * 60 * 1000)) return;
  dncBusy = true;
  try {
    const all = []; let fine = false;
    for (let i = 0; i < 20; i++) {
      const { data, error } = await sb.from('dnc_results').select('phone, on_list, checked_on').order('phone').range(i * 500, i * 500 + 499);
      if (error || !data) break; all.push(...data); if (data.length < 500) { fine = true; break; }
    }
    if (fine && all.length) {
      const r = dncPut(all.map(d => ({ key: d.phone, on: d.on_list !== false, day: String(d.checked_on).slice(0, 10) })));
      if (r.ok || r.hit) { toast(`Do Not Call check loaded: ${r.ok} clear, ${r.hit} letter or door only`); if (route === 'today' && !document.getElementById('modal')) rerender(); }
    }
  } catch (e) { /* tries again on the next visit */ }
  dncAt = Date.now(); dncBusy = false;
}
/* ---------- one okay for everything found in your own records ---------- */
const enrichAsk = r => /check|on hold/i.test(r.source || ''); /* left unticked: needs a look first */
function enrichBatch() { return enrichList.filter(r => { const c = byId('contacts', r.contact_id); return c && (r.field === 'phone' ? !allPhones(c).some(p => phoneKey(p) === phoneKey(r.value)) : !c[r.field]); }); }
function enrichBatchButton() { const n = enrichBatch().length; return n > 3 ? `<p style="margin:0 0 10px"><button class="btn pri" data-act="enrich-batch">Review and add all ${n} at once</button></p>` : ''; }
function enrichBatchModal() {
  const rows = enrichBatch().map(r => ({ r, c: byId('contacts', r.contact_id) })).sort((a, b) => enrichAsk(b.r) - enrichAsk(a.r) || (TIERS.indexOf(a.c.tier) + 1 || 9) - (TIERS.indexOf(b.c.tier) + 1 || 9) || fullName(a.c).localeCompare(fullName(b.c)));
  const ask = rows.filter(x => enrichAsk(x.r)).length;
  const m = modal(`<h2>Found in your own records</h2><p class="muted small">Untick anything that looks wrong, then add the rest. Nothing already on a card is replaced.${ask ? ` The first ${ask} start unticked because they need a look.` : ''}</p>
  <div style="max-height:50vh;overflow:auto"><ul class="rows">${rows.map(({ r, c }) => `<li class="row"><label class="check" style="flex:1"><input type="checkbox" data-bid="${esc(r.id)}"${enrichAsk(r) ? '' : ' checked'}><span><b>${esc(fullName(c))}</b> <span class="small muted">${esc(c.tier || '')}</span><br><span class="small">${ENRICH_FIELDS[r.field]}: ${esc(r.field === 'phone' ? normPhone(r.value) : r.value)} · ${esc(r.source)}</span></span></label></li>`).join('')}</ul></div>
  <div class="mf"><button class="btn" data-x>Cancel</button><button class="btn pri" data-y></button></div>`, { wide: true });
  const picked = () => $$('[data-bid]', m).filter(b => b.checked).map(b => b.dataset.bid), y = m.querySelector('[data-y]');
  const label = () => { const n = picked().length; y.textContent = `Add ${n}`; y.disabled = !n; }; label(); m.addEventListener('change', label);
  m.querySelector('[data-x]').onclick = closeModal;
  y.onclick = async () => { const ids = picked(); y.disabled = true; closeModal(); await enrichAddAll(ids); };
}
async function enrichAddAll(ids) {
  const set = new Set(ids); let n = 0;
  for (const r of enrichBatch().filter(x => set.has(String(x.id)))) {
    const c = byId('contacts', r.contact_id);
    if (r.field === 'phone') { setPhones(c, [...allPhones(c), normPhone(r.value)]); lookMark(c, r); } else { if (c[r.field]) continue; c[r.field] = String(r.value).trim(); }
    S.acts.unshift({ id: uid(), at: today(), ts: Date.now(), type: 'contact', tid: c.id, kind: 'enrich', outcome: '', note: `${ENRICH_FIELDS[r.field]} from ${r.source}` }); n++;
  }
  bumpRhythm(); save(); enrichList = enrichList.filter(r => !set.has(String(r.id))); rerender(); toast(`Added ${n} to your cards`);
  let bad = false;
  for (let i = 0; i < ids.length; i += 50) { try { const { error } = await sb.from('contact_suggestions').update({ status: 'approved', decided_at: new Date().toISOString() }).in('id', ids.slice(i, i + 50)); if (error) bad = true; } catch (e) { bad = true; } }
  if (bad) toast("Added. A few may show again, and adding them twice won't double them");
}
document.addEventListener('click', e => {
  const a = e.target.closest('[data-act]'); if (!a) return; const d = a.dataset;
  if (!['cl-log', 'cl-skip', 'cl-notext', 'hr-exp', 'hr-undo', 'enrich-batch'].includes(d.act)) return;
  e.preventDefault(); e.stopPropagation();
  if (d.act === 'cl-log') return clLog(d.type, d.id, d.out);
  if (d.act === 'hr-exp') return hrExpired(d.id);
  if (d.act === 'hr-undo') { const x = byId('expireds', d.id); if (x) { delete x.raised; S.acts.unshift({ id: uid(), at: today(), ts: Date.now(), type: 'expired', tid: x.id, kind: 'note', outcome: '', note: 'Hand-raise taken back' }); save(); toast('Taken off your call list'); reopenDetail(); rerender(); } return; }
  if (d.act === 'enrich-batch') return enrichBatchModal();
  if (!S.clSkip || S.clSkip.at !== today()) S.clSkip = { at: today(), ids: [], texts: [] };
  (d.act === 'cl-skip' ? S.clSkip.ids : S.clSkip.texts).push(d.id); save(); rerender();
}, true);
