/* ============================================================
   Contact clean-up: several phone numbers per person, a High school
   tag for a reunion list, a duplicate finder that suggests merges
   (never merges by itself), merging from a search, and merging two
   pipeline cards for the same deal.
   ============================================================ */
Object.assign(ACT_KINDS, { mergedDeal: 'Merged duplicate deal' }); NOT_TOUCH.add('mergedDeal');

/* ---------- "not the same person" answers ---------- */
const pairKey = (a, b) => [a, b].sort().join('|');
function isNotDupe(a, b) { return Array.isArray(S.notDupes) && S.notDupes.includes(pairKey(a, b)); }
function markNotDupe(a, b) { S.notDupes = Array.isArray(S.notDupes) ? S.notDupes : []; const k = pairKey(a, b); if (!S.notDupes.includes(k)) S.notDupes.push(k); save(); }

/* ---------- the duplicate finder ---------- */
const DUPE_STRONG = ['same phone', 'same email', 'same Lofty lead', 'same Facebook', 'same Instagram', 'same name'];
let dupeCache = null;
function findDupePairs() {
  const sig = S.contacts.length + ':' + (S.notDupes || []).length + ':' + S.contacts.reduce((a, c) => a + (c.first || '').length + (c.last || '').length + allPhones(c).length + (c.email ? 1 : 0), 0);
  if (dupeCache && dupeCache.sig === sig && dupeCache.S === S) return dupeCache.pairs;
  const groups = new Map(); const add = (k, c) => { if (!k) return; let g = groups.get(k); if (!g) groups.set(k, g = []); if (!g.includes(c)) g.push(c); };
  for (const c of S.contacts) {
    allPhones(c).map(mDigits).filter(p => p.length === 10).forEach(p => add('p:' + p, c));
    const em = String(c.email || '').trim().toLowerCase(); if (em) add('e:' + em, c);
    if (c.loftyId) add('l:' + c.loftyId, c);
    if (c.fb && mLink(c.fb)) add('f:' + mLink(c.fb), c);
    if (c.ig && mLink(c.ig)) add('i:' + mLink(c.ig), c);
    const f1 = mTokens(c.first)[0];
    if (f1) mSurnames(c.last).forEach(t => add('n:' + f1 + '|' + t, c));
    if (f1 && /^\d{4}-\d\d-\d\d$/.test(String(c.birthday || ''))) add('b:' + f1 + '|' + c.birthday, c);
  }
  const seen = new Set(), pairs = [];
  for (const [k, g] of groups) {
    if (g.length < 2 || g.length > (k[0] === 'n' ? 4 : 6)) continue; /* a name shared by many people, or an office line, says nothing */
    for (let i = 0; i < g.length; i++) for (let j = i + 1; j < g.length; j++) {
      const a = g[i], b = g[j], pk = pairKey(a.id, b.id); if (seen.has(pk)) continue; seen.add(pk);
      if (isNotDupe(a.id, b.id)) continue;
      const why = dupReasons(a, b); if (why.length) pairs.push({ a, b, why, strong: why.some(w => DUPE_STRONG.includes(w)) });
    }
  }
  const rank = p => (p.strong ? 10 : 0) + p.why.length + (TIERS.includes(p.a.tier) || TIERS.includes(p.b.tier) ? 0.5 : 0);
  pairs.sort((x, y) => rank(y) - rank(x) || fullName(x.a).localeCompare(fullName(y.a)));
  dupeCache = { sig, S, pairs }; return pairs;
}
const dupeWho = c => `<b>${esc(fullName(c))}</b> <span class="small muted">${esc([c.tier || 'No tier', c.source, allPhones(c)[0], c.email].filter(Boolean).join(' · '))} · ${mHistory(c.id)} history</span>`;
function dupeRow(p) {
  return `<li class="row"><div class="row-main"><div class="row-t">${dupeWho(p.a)}</div><div class="row-t">${dupeWho(p.b)}</div><div class="row-s"><span class="tag acc">${esc(p.why.join(', '))}</span></div></div><div class="row-act"><button class="btn sm pri" data-act="dupe-merge" data-a="${p.a.id}" data-b="${p.b.id}">Merge…</button><button class="btn sm ghost" data-act="dupe-no" data-a="${p.a.id}" data-b="${p.b.id}">Not the same person</button></div></li>`;
}
/* The callout on Sphere: how many likely duplicates there are */
function dupeSummaryHtml() {
  const n = findDupePairs().length; if (!n) return '';
  return `<div class="callout" style="margin-top:12px"><b>${n} ${n === 1 ? 'pair looks' : 'pairs look'} like the same person listed twice.</b> <span class="small muted">Same phone, email, Facebook or Instagram link, or the same or a close name. Nothing merges until you choose.</span> <button class="btn sm" data-act="dupe-review">Review possible duplicates</button></div>`;
}
let dupeShown = 25;
function dupeReview() {
  const pairs = findDupePairs(); closeModal();
  if (!pairs.length) { toast('No likely duplicates left'); rerender(); return; }
  const m = modal(`<h2>Possible duplicates</h2><p class="muted small">${pairs.length} ${pairs.length === 1 ? 'pair' : 'pairs'}. Merge folds one record into the other and keeps every phone number, note and bit of history. You pick which details stay on the next step.</p>
  <ul class="rows">${pairs.slice(0, dupeShown).map(dupeRow).join('')}</ul>
  ${pairs.length > dupeShown ? `<p><button class="btn sm" data-more>Show ${Math.min(25, pairs.length - dupeShown)} more</button></p>` : ''}
  <div class="mf"><button class="btn ghost" data-x>Done</button></div>`, { wide: true });
  m.querySelector('[data-x]').onclick = () => { closeModal(); rerender(); };
  const more = m.querySelector('[data-more]'); if (more) more.onclick = () => { dupeShown += 25; dupeReview(); };
}
/* In a search: people in the results who look like the same person */
function dupeSearchHtml(list) {
  if (!list || list.length < 2 || list.length > 80) return '';
  const pairs = [];
  for (let i = 0; i < list.length; i++) for (let j = i + 1; j < list.length; j++) { const a = list[i], b = list[j]; if (isNotDupe(a.id, b.id)) continue; const why = dupReasons(a, b); if (why.length) pairs.push({ a, b, why }); }
  if (!pairs.length) return '';
  return `<div class="callout" style="margin-bottom:10px"><b>These look like the same person</b><ul class="rows" style="margin-top:6px">${pairs.slice(0, 6).map(dupeRow).join('')}</ul></div>`;
}
/* On a contact's card */
function dupeCardHtml(c) {
  const d = likelyDupes(c).filter(x => x.why.some(w => DUPE_STRONG.includes(w)) || x.why.includes('similar name')).slice(0, 3); if (!d.length) return '';
  return `<div class="callout warn" style="margin-bottom:12px"><b>This may be the same person as ${d.map(x => esc(fullName(x.o))).join(', ')}</b><div class="small muted">${d.map(x => `${esc(fullName(x.o))}: ${esc(x.why.join(', '))}${x.o.source ? ' · ' + esc(x.o.source) : ''}`).join('<br>')}</div><div class="inline" style="margin-top:8px">${d.map(x => `<button class="btn sm pri" data-act="dupe-merge" data-a="${c.id}" data-b="${x.o.id}">Merge with ${esc(fullName(x.o))}${d.length > 1 ? ' (' + esc(x.o.source || x.o.tier || '') + ')' : ''}</button><button class="btn sm ghost" data-act="dupe-no" data-a="${c.id}" data-b="${x.o.id}">Not the same</button>`).join('')}</div></div>`;
}

/* ---------- several phone numbers ---------- */
function phoneEditorHtml(c, list = 'contacts') {
  const nums = allPhones(c); const type = list === 'expireds' ? 'expired' : 'contact';
  const at = `data-id="${c.id}" data-list="${list}"`;
  const row = (p, i) => `<div class="phonerow"><input data-phone-i="${i}" ${at} value="${esc(p)}" inputmode="tel" aria-label="${i ? 'Phone ' + (i + 1) : 'Main phone'}">${i === 0 ? '<span class="tag">Main</span>' : `<button type="button" class="btn sm ghost" data-act="phone-main" ${at} data-i="${i}">Make main</button>`}<a class="btn sm" href="${telHref(p)}" data-act="open-log" data-type="${type}" data-id="${c.id}" data-kind="call">Call</a><a class="btn sm" href="${smsHref(p)}" data-act="open-log" data-type="${type}" data-id="${c.id}" data-kind="text">Text</a><button type="button" class="btn sm ghost" data-act="phone-del" ${at} data-i="${i}" aria-label="Remove ${esc(p)}">Remove</button></div>`;
  return `<div class="f wide"><span>Phone numbers</span>${nums.map(row).join('')}<div class="phonerow"><input data-phone-i="${nums.length}" ${at} inputmode="tel" placeholder="${nums.length ? 'Add another number' : 'Add a phone number'}" aria-label="Add a phone number"></div><small class="muted">Each number is kept on its own. Paste several at once and they're split.</small></div>`;
}
const phoneOwner = el => byId(el.dataset.list === 'expireds' ? 'expireds' : 'contacts', el.dataset.id);
document.addEventListener('change', e => {
  const el = e.target.closest('[data-phone-i]'); if (!el) return;
  const c = phoneOwner(el); if (!c) return;
  const list = allPhones(c); const i = +el.dataset.phoneI; const v = el.value.trim();
  list.splice(i, i < list.length ? 1 : 0, ...splitPhones(v)); setPhones(c, list); save(); toast(v ? 'Saved' : 'Number removed'); reopenDetail(); rerender();
});

/* ---------- High school tag and reunion list ---------- */
const HS_TAG = 'High school';
const hasTag = (c, t) => tagList(c).some(x => x.toLowerCase() === t.toLowerCase());
function setTag(c, t, on) { const l = tagList(c).filter(x => x.toLowerCase() !== t.toLowerCase()); if (on) l.push(t); c.tags = l.join(', '); }
const isHS = c => hasTag(c, HS_TAG);
function reunionCSV(list) {
  download('reunion-list-' + today() + '.csv', toCSV([['First Name', 'Last Name', 'Phone', 'Other Phones', 'Email', 'Facebook', 'Instagram', 'Mailing Address', 'Tier'], ...list.map(c => { const ph = allPhones(c); return [c.first, c.last, ph[0] || '', ph.slice(1).join('; '), c.email, c.fb, c.ig, c.address, c.tier]; })]));
}
function reunionHtml() {
  const list = S.contacts.filter(isHS);
  const withWay = list.filter(c => allPhones(c).length || c.email || c.fb || c.ig).length;
  return `<div class="callout" style="margin-bottom:10px"><b>Reunion list: ${list.length} ${list.length === 1 ? 'person' : 'people'} tagged High school</b><div class="small muted">${withWay} of them have a phone, email, Facebook or Instagram on their card. Tag more from any card, or select people below and tap Tag high school.</div>${list.length ? `<div class="inline" style="margin-top:8px"><button class="btn sm pri" data-act="hs-download">Download reunion list (CSV)</button><button class="btn sm" data-act="hs-copy">Copy names</button></div>` : ''}</div>`;
}

/* ---------- merging two pipeline cards for the same deal ---------- */
const dealKey = d => (d.type || '') + '|' + mName(d.name);
function dealMergeReview(aId, bId) {
  const a = byId('deals', aId), b = byId('deals', bId); if (!a || !b) return;
  const card = d => `<div class="card" style="flex:1;min-width:220px"><b>${esc(d.name)}</b><div class="small">${esc(DEAL_TYPES[d.type] || d.type)} · ${esc(d.stage)}</div><div class="small muted">${[d.price ? fmt$(d.price) : '', d.source, d.closeDate ? 'Close ' + niceDate(d.closeDate) : '', d.updated ? 'Updated ' + niceDate(d.updated) : ''].filter(Boolean).map(esc).join(' · ') || 'No price or dates'}</div>${d.notes ? `<div class="small" style="margin-top:6px">${esc(String(d.notes).slice(0, 200))}</div>` : ''}<button class="btn sm pri" style="margin-top:8px" data-keep="${d.id}">Keep this card</button></div>`;
  const m = modal(`<h2>Merge two deal cards</h2><p class="small muted">Pick the card that stays. Its stage and price stay; anything only the other card has fills in, and the other card's stage, price and notes are saved in the notes. Its history moves over too.</p><div class="inline" style="align-items:stretch">${card(a)}${card(b)}</div><div class="mf"><button class="btn ghost" data-x>Cancel</button></div>`, { wide: true });
  m.querySelector('[data-x]').onclick = closeModal;
  m.querySelectorAll('[data-keep]').forEach(x => x.onclick = () => { const keep = x.dataset.keep; mergeDeals(keep, keep === aId ? bId : aId); closeModal(); toast('Deal cards merged'); rerender(); });
}
function mergeDeals(keepId, dupId) {
  const keep = byId('deals', keepId), dup = byId('deals', dupId); if (!keep || !dup || keep === dup) return false;
  const left = [];
  for (const k of ['name', 'type', 'stage', 'price', 'commPct', 'fee', 'source', 'closeDate', 'srcType', 'srcId']) {
    const blank = v => v === undefined || v === null || v === '' || v === 0;
    if (blank(dup[k])) continue;
    if (blank(keep[k])) keep[k] = dup[k];
    else if (String(keep[k]) !== String(dup[k]) && ['stage', 'price', 'source', 'closeDate', 'name'].includes(k)) left.push(`${k === 'closeDate' ? 'close date' : k}: ${k === 'price' ? fmt$(dup[k]) : dup[k]}`);
  }
  const extra = [dup.notes, left.length ? 'From the merged card (' + today() + '): ' + left.join('; ') : ''].filter(x => String(x || '').trim()).join('\n');
  if (extra && !String(keep.notes || '').includes(extra)) keep.notes = [keep.notes, extra].filter(x => String(x || '').trim()).join('\n\n');
  S.acts.forEach(x => { if (x.type === 'deal' && x.tid === dupId) x.tid = keepId; });
  S.enroll.forEach(x => { if (x.type === 'deal' && x.tid === dupId) x.tid = keepId; });
  for (const k in S) if (Array.isArray(S[k]) && k !== 'deals') S[k].forEach(o => { if (o && typeof o === 'object' && o.dealId === dupId) o.dealId = keepId; });
  S.deals = S.deals.filter(d => d.id !== dupId); keep.updated = today();
  S.acts.unshift({ id: uid(), at: today(), ts: Date.now(), type: 'deal', tid: keepId, kind: 'mergedDeal', outcome: '', note: 'Merged in duplicate card: ' + dup.name + ' (' + dup.stage + ')' });
  save(); return true;
}
function dealMergePick(id) {
  const d = byId('deals', id); if (!d) return;
  const others = S.deals.filter(x => x.id !== id).sort((x, y) => (dealKey(y) === dealKey(d)) - (dealKey(x) === dealKey(d)) || (y.type === d.type) - (x.type === d.type));
  closeModal();
  const m = modal(`<h2>Merge ${esc(d.name)} with…</h2><p class="small muted">Pick the other card for the same deal.</p><ul class="rows">${others.slice(0, 30).map(o => `<li class="row"><div class="row-main"><div class="row-t">${esc(o.name)}${dealKey(o) === dealKey(d) ? ' <span class="tag acc">same name and type</span>' : ''}</div><div class="row-s">${esc(DEAL_TYPES[o.type] || o.type)} · ${esc(o.stage)}${o.price ? ' · ' + fmt$(o.price) : ''}</div></div><div class="row-act"><button class="btn sm pri" data-pick="${o.id}">Choose</button></div></li>`).join('') || '<li class="empty">No other deals.</li>'}</ul><div class="mf"><button class="btn ghost" data-x>Cancel</button></div>`, { wide: true });
  m.querySelector('[data-x]').onclick = closeModal;
  m.addEventListener('click', e => { const b = e.target.closest('[data-pick]'); if (b) { closeModal(); dealMergeReview(id, b.dataset.pick); } });
}
/* Pipeline search: hides cards that don't match, and offers merges for look-alike cards and people */
let pipeQ = '';
function pipeSearch() {
  const q = pipeQ.toLowerCase().trim();
  $$('.bcard').forEach(el => { const d = byId('deals', el.dataset.deal); el.hidden = !!q && !!d && ![d.name, d.source, d.notes].join(' ').toLowerCase().includes(q); });
  const box = $('#pipedupe'); if (!box) return;
  if (q.length < 2) { box.innerHTML = ''; return; }
  const deals = S.deals.filter(d => [d.name, d.source, d.notes].join(' ').toLowerCase().includes(q));
  const dealPairs = []; for (let i = 0; i < deals.length; i++) for (let j = i + 1; j < deals.length; j++) if (mName(deals[i].name) && mName(deals[i].name) === mName(deals[j].name)) dealPairs.push([deals[i], deals[j]]);
  const d10 = q.replace(/\D/g, '');
  const people = S.contacts.filter(c => fullName(c).toLowerCase().includes(q) || (d10.length >= 4 && allPhones(c).some(p => mDigits(p).includes(d10))) || String(c.email || '').toLowerCase().includes(q)).slice(0, 40);
  box.innerHTML = `${dealPairs.length ? `<div class="callout" style="margin-bottom:10px"><b>Deal cards that may be the same deal</b><ul class="rows" style="margin-top:6px">${dealPairs.slice(0, 6).map(([a, b]) => `<li class="row"><div class="row-main"><div class="row-t">${esc(a.name)}: ${esc(DEAL_TYPES[a.type] || a.type)} · ${esc(a.stage)}</div><div class="row-t">${esc(b.name)}: ${esc(DEAL_TYPES[b.type] || b.type)} · ${esc(b.stage)}</div></div><div class="row-act"><button class="btn sm pri" data-act="deal-merge" data-a="${a.id}" data-b="${b.id}">Merge…</button></div></li>`).join('')}</ul></div>` : ''}
  ${dupeSearchHtml(people)}
  ${people.length ? `<div class="card" style="margin-bottom:12px"><b class="small">People matching "${esc(pipeQ.trim())}"</b><ul class="rows" style="margin-top:6px">${people.slice(0, 8).map(c => `<li class="row"><span class="tier ${tierCls(c.tier)}">${c.tier || '—'}</span><div class="row-main"><div class="row-t">${esc(fullName(c))}</div><div class="row-s">${esc([c.source, ...allPhones(c), c.email].filter(Boolean).join(' · ')) || '<span class="muted">No phone or email</span>'}</div></div><div class="row-act"><button class="btn sm" data-act="open-contact" data-id="${c.id}">Open</button><button class="btn sm" data-act="merge-contact" data-id="${c.id}">Merge with…</button></div></li>`).join('')}</ul></div>` : ''}`;
}

/* ---------- buttons ---------- */
document.addEventListener('click', e => {
  const a = e.target.closest('[data-act]'); if (!a) return; const d = a.dataset;
  const refresh = () => { rerender(); if (detailOpen && $('#drawer')) reopenDetail(); };
  switch (d.act) {
    case 'dupe-review': dupeShown = 25; dupeReview(); break;
    case 'dupe-merge': { e.preventDefault(); const inList = !!a.closest('#modal'); closeModal(); mergeReview(d.a, d.b, false, inList ? () => dupeReview() : undefined); break; }
    case 'dupe-no': { markNotDupe(d.a, d.b); toast("Got it, they're two different people"); if (a.closest('#modal')) dupeReview(); else refresh(); break; }
    case 'soi-bulk-merge': { const ids = [...soiUI.sel]; if (ids.length === 2) { soiUI.sel.clear(); mergeReview(ids[0], ids[1]); } else toast('Select exactly two people to merge'); break; }
    case 'soi-bulk-hs': { let n = 0; S.contacts.forEach(c => { if (soiUI.sel.has(c.id) && !isHS(c)) { setTag(c, HS_TAG, true); n++; } }); save(); toast(n ? `Tagged ${n} High school` : 'They already have the High school tag'); rerender(); break; }
    case 'toggle-hs': { const c = byId('contacts', d.id); if (!c) break; const on = !isHS(c); setTag(c, HS_TAG, on); save(); toast(on ? 'Tagged High school' : 'High school tag removed'); refresh(); break; }
    case 'hs-download': reunionCSV(S.contacts.filter(isHS)); break;
    case 'hs-copy': { const t = S.contacts.filter(isHS).map(fullName).join('\n'); (navigator.clipboard ? navigator.clipboard.writeText(t) : Promise.reject()).then(() => toast('Names copied'), () => toast("Couldn't copy here")); break; }
    case 'phone-del': { const c = phoneOwner(a); if (!c) break; const l = allPhones(c); l.splice(+d.i, 1); setPhones(c, l); save(); toast('Number removed'); reopenDetail(); rerender(); break; }
    case 'phone-main': { const c = phoneOwner(a); if (!c) break; const l = allPhones(c); const [p] = l.splice(+d.i, 1); setPhones(c, [p, ...l]); save(); toast('Main number changed'); reopenDetail(); rerender(); break; }
    case 'deal-merge': dealMergeReview(d.a, d.b); break;
    case 'deal-merge-pick': e.preventDefault(); dealMergePick(d.id); break;
    case 'open-contact': if (d.close) closeModal(); break;
  }
});
