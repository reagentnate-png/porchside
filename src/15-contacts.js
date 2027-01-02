/* ============================================================
   Contact clean-up: several phone numbers per person, a High school
   tag for a reunion list, a duplicate finder that suggests merges
   (never merges by itself), merging from a search, and merging two
   pipeline cards for the same deal.
   ============================================================ */
Object.assign(ACT_KINDS, { mergedDeal: 'Merged duplicate deal', linked: 'Linked to your sphere' }); NOT_TOUCH.add('mergedDeal'); NOT_TOUCH.add('linked');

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
  const n = findDupePairs().length, x = typeof findCrossPairs === 'function' ? findCrossPairs().length : 0; if (!n && !x) return '';
  return `${n ? `<div class="callout" style="margin-top:12px"><b>${n} ${n === 1 ? 'pair looks' : 'pairs look'} like the same person listed twice.</b> <span class="small muted">Same phone, email, Facebook or Instagram link, or the same or a close name. Nothing merges until you choose.</span> <button class="btn sm" data-act="dupe-review">Review possible duplicates</button></div>` : ''}${x ? `<div class="callout" style="margin-top:12px"><b>${x} expired-listing owner${x === 1 ? '' : 's'} may already be in your sphere.</b> <button class="btn sm" data-act="exp-dupe-review">Review</button></div>` : ''}`;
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
  const row = (p, i) => `<div class="phonerow"><input data-phone-i="${i}" ${at} value="${esc(p)}" inputmode="tel" aria-label="${i ? 'Phone ' + (i + 1) : 'Main phone'}">${i === 0 ? '<span class="tag">Main</span>' : `<button type="button" class="btn sm ghost" data-act="phone-main" ${at} data-i="${i}">Make main</button>`}${clMay(type, c, p) ? `<a class="btn sm" href="${telHref(p)}" data-act="open-log" data-type="${type}" data-id="${c.id}" data-kind="call">Call</a><a class="btn sm" href="${smsHref(p)}" data-act="open-log" data-type="${type}" data-id="${c.id}" data-kind="text">Text</a>` : `<span class="tag${dncHit(c, p) ? ' crit' : ''}">${dncHit(c, p) ? 'Letter or door only' : 'No calls until they raise a hand'}</span>`}<button type="button" class="btn sm ghost" data-act="phone-del" ${at} data-i="${i}" aria-label="Remove ${esc(p)}">Remove</button></div>`;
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
  const exps = (S.expireds || []).filter(e => isHS(e) && !(e.cid && list.some(c => c.id === e.cid && isHS(c))));
  download('reunion-list-' + today() + '.csv', toCSV([['First Name', 'Last Name', 'Phone', 'Other Phones', 'Email', 'Facebook', 'Instagram', 'Mailing Address', 'Tier', 'Where'], ...list.map(c => { const ph = allPhones(c); return [c.first, c.last, ph[0] || '', ph.slice(1).join('; '), c.email, c.fb, c.ig, c.address, c.tier, 'Sphere']; }),
    ...exps.map(e => { const ph = allPhones(e); return [e.owner || '', '', ph[0] || '', ph.slice(1).join('; '), e.email, '', '', e.mailAddr || e.address, '', 'Expired listing ' + (e.address || '')]; })]));
}
function reunionHtml() {
  const exps = (S.expireds || []).filter(e => isHS(e) && !(e.cid && isHS(byId('contacts', e.cid) || {}))).length;
  const list = S.contacts.filter(isHS);
  const withWay = list.filter(c => allPhones(c).length || c.email || c.fb || c.ig).length;
  return `<div class="callout" style="margin-bottom:10px"><b>Reunion list: ${list.length} ${list.length === 1 ? 'person' : 'people'} tagged High school${exps ? `, plus ${exps} expired-listing owner${exps === 1 ? '' : 's'}` : ''}</b><div class="small muted">${withWay} of them have a phone, email, Facebook or Instagram on their card. Tag more from any card, or select people below and tap Tag high school.</div>${list.length || exps ? `<div class="inline" style="margin-top:8px"><button class="btn sm pri" data-act="hs-download">Download reunion list (CSV)</button><button class="btn sm" data-act="hs-copy">Copy names</button></div>` : ''}</div>`;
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
  const exps = (S.expireds || []).filter(e => [e.address, e.owner, e.mls].join(' ').toLowerCase().includes(q) || (d10.length >= 4 && allPhones(e).some(p => mDigits(p).includes(d10)))).slice(0, 20);
  box.innerHTML = `${expSearchDupeHtml(exps)}${exps.length ? `<div class="card" style="margin-bottom:12px"><b class="small">Expired listings matching "${esc(pipeQ.trim())}"</b><ul class="rows" style="margin-top:6px">${exps.slice(0, 6).map(e => `<li class="row"><div class="row-main"><div class="row-t">${expWho(e)}</div></div><div class="row-act"><button class="btn sm" data-act="open-expired" data-id="${e.id}">Open</button><button class="btn sm" data-act="exp-merge-pick" data-id="${e.id}">Merge with…</button></div></li>`).join('')}</ul></div>` : ''}${dealPairs.length ? `<div class="callout" style="margin-bottom:10px"><b>Deal cards that may be the same deal</b><ul class="rows" style="margin-top:6px">${dealPairs.slice(0, 6).map(([a, b]) => `<li class="row"><div class="row-main"><div class="row-t">${esc(a.name)}: ${esc(DEAL_TYPES[a.type] || a.type)} · ${esc(a.stage)}</div><div class="row-t">${esc(b.name)}: ${esc(DEAL_TYPES[b.type] || b.type)} · ${esc(b.stage)}</div></div><div class="row-act"><button class="btn sm pri" data-act="deal-merge" data-a="${a.id}" data-b="${b.id}">Merge…</button></div></li>`).join('')}</ul></div>` : ''}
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
    case 'dupe-no': { markNotDupe(d.a, d.b); toast("Got it, they're not the same"); if (a.closest('#modal')) { if (/Expired/.test(($('#modal h2') || {}).textContent || '')) expDupeReview(); else dupeReview(); } else refresh(); break; }
    case 'soi-bulk-merge': { const ids = [...soiUI.sel]; if (ids.length === 2) { soiUI.sel.clear(); mergeReview(ids[0], ids[1]); } else toast('Select exactly two people to merge'); break; }
    case 'soi-bulk-hs': { let n = 0; S.contacts.forEach(c => { if (soiUI.sel.has(c.id) && !isHS(c)) { setTag(c, HS_TAG, true); n++; } }); save(); toast(n ? `Tagged ${n} High school` : 'They already have the High school tag'); rerender(); break; }
    case 'toggle-hs': { const c = byId('contacts', d.id); if (!c) break; const on = !isHS(c); setTag(c, HS_TAG, on); save(); toast(on ? 'Tagged High school' : 'High school tag removed'); refresh(); break; }
    case 'hs-download': reunionCSV(S.contacts.filter(isHS)); break;
    case 'hs-copy': { const t = [...S.contacts.filter(isHS).map(fullName), ...(S.expireds || []).filter(e => isHS(e) && e.owner && !(e.cid && isHS(byId('contacts', e.cid) || {}))).map(e => e.owner)].join('\n'); (navigator.clipboard ? navigator.clipboard.writeText(t) : Promise.reject()).then(() => toast('Names copied'), () => toast("Couldn't copy here")); break; }
    case 'phone-del': { const c = phoneOwner(a); if (!c) break; const l = allPhones(c); l.splice(+d.i, 1); setPhones(c, l); save(); toast('Number removed'); reopenDetail(); rerender(); break; }
    case 'phone-main': { const c = phoneOwner(a); if (!c) break; const l = allPhones(c); const [p] = l.splice(+d.i, 1); setPhones(c, [p, ...l]); save(); toast('Main number changed'); reopenDetail(); rerender(); break; }
    case 'deal-merge': dealMergeReview(d.a, d.b); break;
    case 'deal-merge-pick': e.preventDefault(); dealMergePick(d.id); break;
    case 'open-contact': if (d.close) closeModal(); break;
  }
});

/* ============================================================
   The same clean-up for expired-listing owners (MLS expireds and
   Goals page sellers): duplicate listings, merging two of them,
   owners who are also someone in your sphere, and the High school tag.
   ============================================================ */
const expStreet = e => normAddr(String(e.address || '').split(',')[0]);
const OWNER_STOP = new Set(['llc', 'inc', 'trust', 'trustee', 'trustees', 'estate', 'of', 'the', 'and', 'etal', 'et', 'al', 'living', 'revocable', 'family', 'bank', 'homeowner', 'owner', 'jr', 'sr', 'ii', 'iii', 'mr', 'mrs', 'ms']);
const ownerTokens = e => new Set(mTokens(e.owner).filter(t => !OWNER_STOP.has(t)));
function expDupReasons(a, b) {
  if (!a || !b || a.id === b.id) return [];
  const why = [];
  if (a.mls && String(a.mls) === String(b.mls)) why.push('same MLS number');
  if (expStreet(a) && expStreet(a) === expStreet(b) && (!a.zip || !b.zip || a.zip === b.zip)) why.push('same address');
  const ph = new Set(allPhones(a).map(mDigits).filter(p => p.length === 10)); if (allPhones(b).map(mDigits).some(p => ph.has(p))) why.push('same phone');
  if (!why.length) return why; /* one owner with two homes is not a duplicate listing */
  const ta = ownerTokens(a), tb = [...ownerTokens(b)]; if (ta.size && tb.length && tb.filter(t => ta.has(t)).length >= Math.min(2, ta.size, tb.length)) why.push('same owner');
  return why;
}
function findExpPairs() {
  const E = S.expireds || []; const groups = new Map(); const add = (k, e) => { let g = groups.get(k); if (!g) groups.set(k, g = []); if (!g.includes(e)) g.push(e); };
  for (const e of E) { if (e.mls) add('m:' + e.mls, e); if (expStreet(e)) add('a:' + expStreet(e), e); allPhones(e).map(mDigits).filter(p => p.length === 10).forEach(p => add('p:' + p, e)); }
  const seen = new Set(), out = [];
  for (const g of groups.values()) { if (g.length < 2 || g.length > 6) continue; for (let i = 0; i < g.length; i++) for (let j = i + 1; j < g.length; j++) { const pk = pairKey(g[i].id, g[j].id); if (seen.has(pk) || isNotDupe(g[i].id, g[j].id)) continue; seen.add(pk); const why = expDupReasons(g[i], g[j]); if (why.length) out.push({ a: g[i], b: g[j], why }); } }
  return out;
}
/* Sphere people who look like the owner of an expired listing */
function sphereMatchesFor(e) {
  const ph = new Set(allPhones(e).map(mDigits).filter(p => p.length === 10)); const em = String(e.email || '').trim().toLowerCase();
  const ot = ownerTokens(e); const out = [];
  for (const c of S.contacts) {
    if (e.cid === c.id) { out.push({ c, why: ['linked'] }); continue; }
    if (isNotDupe(e.id, c.id)) continue;
    const why = [];
    if (allPhones(c).map(mDigits).some(p => ph.has(p))) why.push('same phone');
    if (em && String(c.email || '').trim().toLowerCase() === em) why.push('same email');
    const f1 = mTokens(c.first)[0], sur = mSurnames(c.last);
    if (f1 && sur.length && ot.has(f1) && sur.some(t => ot.has(t))) why.push('owner name matches');
    if (why.length) out.push({ c, why });
  }
  return out.slice(0, 4);
}
function findCrossPairs() {
  const out = []; for (const e of S.expireds || []) for (const m of sphereMatchesFor(e)) if (!m.why.includes('linked')) out.push({ e, c: m.c, why: m.why }); return out;
}
const expWho = e => `<b>${esc(e.address || '(no address)')}</b> <span class="small muted">${esc([e.owner, EXP_STATUS[e.status], e.mls ? 'MLS ' + e.mls : '', allPhones(e)[0]].filter(Boolean).join(' · '))}</span>`;
const expPairRow = p => `<li class="row"><div class="row-main"><div class="row-t">${expWho(p.a)}</div><div class="row-t">${expWho(p.b)}</div><div class="row-s"><span class="tag acc">${esc(p.why.join(', '))}</span></div></div><div class="row-act"><button class="btn sm pri" data-act="exp-merge" data-a="${p.a.id}" data-b="${p.b.id}">Merge…</button><button class="btn sm ghost" data-act="dupe-no" data-a="${p.a.id}" data-b="${p.b.id}">Not the same</button></div></li>`;
const crossRow = p => `<li class="row"><div class="row-main"><div class="row-t">${expWho(p.e)}</div><div class="row-t">In your sphere: ${dupeWho(p.c)}</div><div class="row-s"><span class="tag acc">${esc(p.why.join(', '))}</span></div></div><div class="row-act"><button class="btn sm pri" data-act="exp-link" data-e="${p.e.id}" data-c="${p.c.id}">Link them</button><button class="btn sm" data-act="open-contact" data-close="1" data-id="${p.c.id}">Open person</button><button class="btn sm ghost" data-act="dupe-no" data-a="${p.e.id}" data-b="${p.c.id}">Not the same</button></div></li>`;
function expDupeSummaryHtml() {
  const a = findExpPairs().length, b = findCrossPairs().length; if (!a && !b) return '';
  return `<div class="callout" style="margin-top:12px"><b>${[a ? `${a} expired listing${a === 1 ? '' : 's'} may be listed twice` : '', b ? `${b} owner${b === 1 ? '' : 's'} may already be in your sphere` : ''].filter(Boolean).join(', and ')}.</b> <span class="small muted">Nothing merges or links until you choose.</span> <button class="btn sm" data-act="exp-dupe-review">Review</button></div>`;
}
function expDupeReview() {
  const pairs = findExpPairs(), cross = findCrossPairs(); closeModal();
  if (!pairs.length && !cross.length) { toast('No likely duplicates left'); rerender(); return; }
  const m = modal(`<h2>Expired listings: possible duplicates</h2>
  ${pairs.length ? `<h3>Listed twice</h3><p class="small muted">Merge keeps one listing and folds the other in: every phone number, note, step and bit of history moves over, and anything that differs is saved in the notes.</p><ul class="rows">${pairs.slice(0, 40).map(expPairRow).join('')}</ul>` : ''}
  ${cross.length ? `<h3>Owners who may already be in your sphere</h3><p class="small muted">Link them keeps both records (one is a listing, one is a person), shows each on the other's card, and puts every phone number on both.</p><ul class="rows">${cross.slice(0, 40).map(crossRow).join('')}</ul>` : ''}
  <div class="mf"><button class="btn ghost" data-x>Done</button></div>`, { wide: true });
  m.querySelector('[data-x]').onclick = () => { closeModal(); rerender(); };
}
function expSearchDupeHtml(list) {
  if (!list || list.length < 2 || list.length > 80) return '';
  const pairs = []; for (let i = 0; i < list.length; i++) for (let j = i + 1; j < list.length; j++) { if (isNotDupe(list[i].id, list[j].id)) continue; const why = expDupReasons(list[i], list[j]); if (why.length) pairs.push({ a: list[i], b: list[j], why }); }
  return pairs.length ? `<div class="callout" style="margin-bottom:10px"><b>These look like the same listing</b><ul class="rows" style="margin-top:6px">${pairs.slice(0, 6).map(expPairRow).join('')}</ul></div>` : '';
}
/* On an expired listing's card */
function expCardHtml(e) {
  const twins = (S.expireds || []).filter(o => o.id !== e.id && !isNotDupe(e.id, o.id)).map(o => ({ o, why: expDupReasons(e, o) })).filter(x => x.why.length).slice(0, 3);
  const people = sphereMatchesFor(e);
  const linked = people.filter(p => p.why.includes('linked')), maybe = people.filter(p => !p.why.includes('linked'));
  return `${linked.map(p => `<div class="callout good" style="margin-bottom:12px"><b>Owner is ${esc(fullName(p.c))} in your sphere</b><div class="inline" style="margin-top:6px"><button class="btn sm" data-act="open-contact" data-id="${p.c.id}">Open ${esc(fullName(p.c))}</button><button class="btn sm ghost" data-act="exp-unlink" data-e="${e.id}">Unlink</button></div></div>`).join('')}
  ${maybe.length ? `<div class="callout warn" style="margin-bottom:12px"><b>This owner may be someone in your sphere</b><div class="small muted">${maybe.map(p => `${esc(fullName(p.c))}: ${esc(p.why.join(', '))}`).join('<br>')}</div><div class="inline" style="margin-top:8px">${maybe.map(p => `<button class="btn sm pri" data-act="exp-link" data-e="${e.id}" data-c="${p.c.id}">Link to ${esc(fullName(p.c))}</button><button class="btn sm" data-act="open-contact" data-id="${p.c.id}">Open</button><button class="btn sm ghost" data-act="dupe-no" data-a="${e.id}" data-b="${p.c.id}">Not the same</button>`).join('')}</div></div>` : ''}
  ${twins.length ? `<div class="callout warn" style="margin-bottom:12px"><b>This listing may be in Porchside twice</b><div class="small muted">${twins.map(x => `${esc(x.o.address)}: ${esc(x.why.join(', '))}`).join('<br>')}</div><div class="inline" style="margin-top:8px">${twins.map(x => `<button class="btn sm pri" data-act="exp-merge" data-a="${e.id}" data-b="${x.o.id}">Merge with ${esc(x.o.address || 'the other')}</button><button class="btn sm ghost" data-act="dupe-no" data-a="${e.id}" data-b="${x.o.id}">Not the same</button>`).join('')}</div></div>` : ''}`;
}
/* On a sphere person's card: listings they own */
function contactExpHtml(c) {
  const own = (S.expireds || []).filter(e => e.cid === c.id);
  const maybe = (S.expireds || []).filter(e => e.cid !== c.id).map(e => ({ e, m: sphereMatchesFor(e).find(x => x.c.id === c.id) })).filter(x => x.m).slice(0, 3);
  return `${own.length ? `<div class="callout" style="margin-bottom:12px"><b>Owns an expired listing</b><div class="inline" style="margin-top:6px">${own.map(e => `<button class="btn sm" data-act="open-expired" data-id="${e.id}">${esc(e.address || 'Listing')}</button>`).join('')}</div></div>` : ''}
  ${maybe.length ? `<div class="callout warn" style="margin-bottom:12px"><b>May be the owner of an expired listing</b><div class="small muted">${maybe.map(x => `${esc(x.e.address || '')}${x.e.owner ? ' (owner ' + esc(x.e.owner) + ')' : ''}: ${esc(x.m.why.join(', '))}`).join('<br>')}</div><div class="inline" style="margin-top:8px">${maybe.map(x => `<button class="btn sm pri" data-act="exp-link" data-e="${x.e.id}" data-c="${c.id}">Link to ${esc(x.e.address || 'listing')}</button><button class="btn sm" data-act="open-expired" data-id="${x.e.id}">Open</button><button class="btn sm ghost" data-act="dupe-no" data-a="${x.e.id}" data-b="${c.id}">Not the same</button>`).join('')}</div></div>` : ''}`;
}
function expMergeReview(aId, bId) {
  const a = byId('expireds', aId), b = byId('expireds', bId); if (!a || !b) return;
  const card = e => `<div class="card" style="flex:1;min-width:220px">${expWho(e)}<div class="small" style="margin-top:4px">${esc([e.price ? fmt$(e.price) : '', e.expDate ? 'Expired ' + niceDate(e.expDate) : '', (e.attempts || 0) + ' attempts', allPhones(e).length + ' phone number' + (allPhones(e).length === 1 ? '' : 's')].filter(Boolean).join(' · '))}</div><button class="btn sm pri" style="margin-top:8px" data-keep="${e.id}">Keep this one</button></div>`;
  closeModal();
  const m = modal(`<h2>Merge two expired listings</h2><p class="small muted">Pick the one that stays. Every phone number, note, plan step and bit of history from the other moves over; anything that differs is saved in the notes.</p><div class="inline" style="align-items:stretch">${card(a)}${card(b)}</div><div class="mf"><button class="btn ghost" data-x>Cancel</button></div>`, { wide: true });
  m.querySelector('[data-x]').onclick = closeModal;
  m.querySelectorAll('[data-keep]').forEach(x => x.onclick = () => { const k = x.dataset.keep; mergeExpireds(k, k === aId ? bId : aId); closeModal(); toast('Expired listings merged'); rerender(); openExpired(k); });
}
function mergeExpireds(keepId, dupId) {
  const keep = byId('expireds', keepId), dup = byId('expireds', dupId); if (!keep || !dup || keep === dup) return false;
  const phones = [...allPhones(keep), ...allPhones(dup)]; const left = [];
  const LABEL = { owner: 'Owner', address: 'Address', city: 'City', zip: 'ZIP', mls: 'MLS', email: 'Email', price: 'List price', dom: 'Days on market', expDate: 'Expired on', listAgent: 'Listed with', mailAddr: 'Mail to', status: 'Status', source: 'Source', beds: 'Beds', baths: 'Baths', sqft: 'Sq ft' };
  for (const k of Object.keys(LABEL)) {
    const blank = v => v === undefined || v === null || v === '' || v === 0;
    if (blank(dup[k])) continue;
    if (blank(keep[k])) keep[k] = dup[k]; else if (String(keep[k]) !== String(dup[k])) left.push(`${LABEL[k]}: ${k === 'status' ? EXP_STATUS[dup[k]] || dup[k] : k === 'price' ? fmt$(dup[k]) : dup[k]}`);
  }
  setPhones(keep, phones);
  keep.attempts = (+keep.attempts || 0) + (+dup.attempts || 0);
  if (dup.lastTouch && (!keep.lastTouch || dup.lastTouch > keep.lastTouch)) keep.lastTouch = dup.lastTouch;
  if (dup.created && (!keep.created || dup.created < keep.created)) keep.created = dup.created;
  if (!keep.cid && dup.cid) keep.cid = dup.cid;
  if ((keep.lat == null || keep.lat === '') && dup.lat != null && dup.lat !== '') { keep.lat = dup.lat; keep.lng = dup.lng; }
  const tags = [...new Set([keep.tags, dup.tags].flatMap(t => String(t || '').split(',')).map(t => t.trim()).filter(Boolean))]; if (tags.length) keep.tags = tags.join(', ');
  const extra = [dup.notes, left.length ? 'From the merged listing (' + today() + '): ' + left.join('; ') : ''].filter(x => String(x || '').trim()).join('\n');
  if (extra && !String(keep.notes || '').includes(extra)) keep.notes = [keep.notes, extra].filter(x => String(x || '').trim()).join('\n\n');
  S.acts.forEach(x => { if (x.type === 'expired' && x.tid === dupId) x.tid = keepId; });
  const active = new Set(S.enroll.filter(x => x.tid === keepId && x.status === 'active').map(x => x.planId));
  S.enroll.forEach(x => { if (x.type !== 'expired' || x.tid !== dupId) return; if (x.status === 'active' && active.has(x.planId)) x.status = 'stopped'; x.tid = keepId; });
  S.deals.forEach(d => { if (d.srcType === 'expired' && d.srcId === dupId) d.srcId = keepId; });
  (S.intake || []).forEach(x => { if (x.expId === dupId) x.expId = keepId; }); /* so the Goals page pull doesn't put the merged one back */
  S.expireds = S.expireds.filter(x => x.id !== dupId);
  if (Array.isArray(S.notDupes)) S.notDupes = S.notDupes.filter(k => !k.split('|').includes(dupId));
  S.acts.unshift({ id: uid(), at: today(), ts: Date.now(), type: 'expired', tid: keepId, kind: 'merged', outcome: '', note: 'Merged in duplicate listing: ' + (dup.address || '') + [...allPhones(dup), dup.owner].filter(Boolean).map(x => ' · ' + x).join('') });
  save(); return true;
}
function expMergePick(id) {
  const e = byId('expireds', id); if (!e) return; closeModal();
  const rank = o => expDupReasons(e, o).length;
  const others = S.expireds.filter(o => o.id !== id).sort((x, y) => rank(y) - rank(x));
  const item = o => `<li class="row"><div class="row-main"><div class="row-t">${expWho(o)}${rank(o) ? ` <span class="tag acc">${esc(expDupReasons(e, o).join(', '))}</span>` : ''}</div></div><div class="row-act"><button class="btn sm pri" data-pick="${o.id}">Choose</button></div></li>`;
  const m = modal(`<h2>Merge ${esc(e.address || 'this listing')} with…</h2><label class="f wide"><span>Search address, owner, MLS # or phone</span><input id="emq" autocomplete="off"></label><ul class="rows" id="emres">${others.slice(0, 15).map(item).join('')}</ul><div class="mf"><button class="btn ghost" data-x>Cancel</button></div>`, { wide: true });
  m.querySelector('[data-x]').onclick = closeModal;
  m.querySelector('#emq').oninput = ev => { const t = ev.target.value.toLowerCase().trim(), dg = t.replace(/\D/g, ''); m.querySelector('#emres').innerHTML = others.filter(o => !t || [o.address, o.owner, o.mls, o.city].join(' ').toLowerCase().includes(t) || (dg.length >= 4 && allPhones(o).some(p => mDigits(p).includes(dg)))).slice(0, 15).map(item).join('') || '<li class="empty">No match.</li>'; };
  m.addEventListener('click', ev => { const b = ev.target.closest('[data-pick]'); if (b) expMergeReview(id, b.dataset.pick); });
}
function linkExpired(eId, cId) {
  const e = byId('expireds', eId), c = byId('contacts', cId); if (!e || !c) return;
  e.cid = c.id; const all = [...allPhones(e), ...allPhones(c)];
  setPhones(e, [e.phone, ...all]); setPhones(c, [c.phone, ...all]);
  S.acts.unshift({ id: uid(), at: today(), ts: Date.now(), type: 'expired', tid: e.id, kind: 'linked', outcome: '', note: 'Owner linked to ' + fullName(c) + ' in your sphere' }); save(); /* not a touch: status stays as it is */
}
document.addEventListener('click', ev => {
  const a = ev.target.closest('[data-act]'); if (!a) return; const d = a.dataset;
  switch (d.act) {
    case 'exp-dupe-review': expDupeReview(); break;
    case 'exp-merge': { ev.preventDefault(); expMergeReview(d.a, d.b); break; }
    case 'exp-merge-pick': expMergePick(d.id); break;
    case 'exp-link': { linkExpired(d.e, d.c); toast('Linked; phone numbers are on both'); if (a.closest('#modal')) expDupeReview(); else { rerender(); if (detailOpen) reopenDetail(); } break; }
    case 'exp-unlink': { const e = byId('expireds', d.e); if (e) { delete e.cid; save(); toast('Unlinked'); rerender(); reopenDetail(); } break; }
    case 'exp-toggle-hs': { const e = byId('expireds', d.id); if (!e) break; const on = !isHS(e); setTag(e, HS_TAG, on); save(); toast(on ? 'Tagged High school' : 'High school tag removed'); rerender(); reopenDetail(); break; }
    case 'exp-bulk-merge': { const ids = [...expUI.sel]; if (ids.length === 2) { expUI.sel.clear(); expMergeReview(ids[0], ids[1]); } else toast('Select exactly two listings to merge'); break; }
  }
});

/* ============================================================
   "Gone quiet": mark that someone stopped answering on a channel
   (social, texts, email, calls). It's logged in their history, never
   changes their tier, puts a marker on their card and on Today, and
   suggests the other ways you have to reach them. Logging a real
   conversation with them clears it. Add a channel to QUIET_CH to extend.
   ============================================================ */
const QUIET_CH = { social: 'social media', text: 'texts', email: 'email', call: 'calls' };
Object.assign(ACT_KINDS, { quiet: 'Gone quiet', unquiet: 'Back in touch' }); NOT_TOUCH.add('quiet'); NOT_TOUCH.add('unquiet');
const quietOn = (x, ch) => !!(x && x.quiet && x.quiet[ch]);
const quietList = x => Object.keys(QUIET_CH).filter(ch => quietOn(x, ch));
const isQuiet = x => quietList(x).length > 0;
const quietWords = list => { const w = list.map(ch => QUIET_CH[ch]); return w.length > 1 ? w.slice(0, -1).join(', ') + ' and ' + w[w.length - 1] : w[0] || ''; };
function setQuiet(type, id, ch, on) {
  const x = byId(type === 'expired' ? 'expireds' : 'contacts', id); if (!x || !QUIET_CH[ch]) return;
  x.quiet = x.quiet || {};
  if (on) x.quiet[ch] = today(); else delete x.quiet[ch];
  if (!Object.keys(x.quiet).length) delete x.quiet;
  /* written straight into history: it isn't a touch, so it doesn't change tier, status, attempts or when they're next due */
  S.acts.unshift({ id: uid(), at: today(), ts: Date.now(), type, tid: id, kind: on ? 'quiet' : 'unquiet', outcome: '', ch, note: on ? 'Gone quiet on ' + QUIET_CH[ch] : 'Back in touch on ' + QUIET_CH[ch] });
  if (typeof bumpRhythm === 'function') bumpRhythm(); save();
}
/* A real conversation means they're back */
const _logActQ = logAct;
logAct = function (type, id, kind, outcome, note) {
  const a = _logActQ.apply(this, arguments);
  if (['conv', 'appt', 'attended'].includes(outcome) || ['referral', 'meeting', 'f2f', 'event'].includes(kind)) { const x = target(type, id); if (x && x.quiet) { delete x.quiet; save(); } }
  return a;
};
/* Other ways to reach them, best first; what's missing says what to add */
function quietSuggestions(x, type) {
  const ph = okPhones(type, x)[0], go = [], need = [];
  const btn = (kind, label, href) => href ? `<a class="btn sm" href="${href}"${/^https?:/.test(href) ? ' target="_blank" rel="noopener"' : ''} data-act="open-log" data-type="${type}" data-id="${x.id}" data-kind="${kind}">${label}</a>` : `<button class="btn sm" data-act="open-log" data-type="${type}" data-id="${x.id}" data-kind="${kind}">${label}</button>`;
  if (!quietOn(x, 'call')) { if (ph) go.push(btn('call', 'Call', telHref(ph))); else if (!allPhones(x).length) need.push('a phone number to call or text'); }
  if (type === 'expired') {
    if (x.address) go.push(btn('doorknock', 'Door knock'));
    go.push(btn('mailer', 'Send a letter'));
  } else {
    go.push(btn('meeting', 'Invite to coffee'));
    if (x.address) { go.push(btn('popby', 'Pop-by')); go.push(btn('handnote', 'Handwritten note')); } else need.push('a mailing address for a pop-by or a handwritten note');
  }
  if (!quietOn(x, 'text') && ph) go.push(btn('text', 'Text', smsHref(ph)));
  if (!quietOn(x, 'email')) { if (x.email) go.push(btn('email', 'Email', 'mailto:' + esc(x.email))); else if (type !== 'expired') need.push('an email'); }
  if (type !== 'expired' && !quietOn(x, 'social')) { if (x.fb) go.push(btn('social', 'Facebook', esc(x.fb))); if (x.ig) go.push(btn('social', 'Instagram', esc(x.ig))); }
  return { go, need };
}
function quietCardHtml(x, type) {
  const q = quietList(x); if (!q.length) return '';
  const s = quietSuggestions(x, type);
  return `<div class="callout warn" style="margin-bottom:12px"><b>Gone quiet on ${quietWords(q)}</b><div class="small muted">${q.map(ch => `${QUIET_CH[ch][0].toUpperCase() + QUIET_CH[ch].slice(1)} since ${niceDate(x.quiet[ch])}`).join(' · ')}${type === 'contact' && x.tier ? ` · still ${esc(x.tier)} tier` : ''}. Try another way:</div><div class="inline" style="margin-top:8px">${s.go.join('')}</div>${s.need.length ? `<div class="small warn-t" style="margin-top:6px">Add ${s.need.length > 1 ? s.need.slice(0, -1).join(', ') + ' and ' + s.need[s.need.length - 1] : s.need[0]} to reach them more ways.</div>` : ''}</div>`;
}
function quietButtonsHtml(x, type) {
  return `<div class="inline small" style="margin-top:8px"><span class="muted">They've gone quiet on:</span>${Object.entries(QUIET_CH).map(([ch, l]) => `<button class="btn sm${quietOn(x, ch) ? ' pri' : ''}" data-act="quiet-toggle" data-type="${type}" data-id="${x.id}" data-ch="${ch}" aria-pressed="${quietOn(x, ch)}" title="${quietOn(x, ch) ? 'Tap if they answer again on ' + l : 'Logs it, keeps their tier, and suggests other ways to reach them'}">${l[0].toUpperCase() + l.slice(1)}${quietOn(x, ch) ? ' ✓' : ''}</button>`).join('')}</div>`;
}
/* Today: people and owners who've gone quiet, with the next way to reach them */
function quietTodaySection() {
  const people = S.contacts.filter(c => isQuiet(c) && !c.dnc && !c.paused).sort((a, b) => (TIERS.indexOf(a.tier) + 1 || 9) - (TIERS.indexOf(b.tier) + 1 || 9));
  const owners = (S.expireds || []).filter(e => isQuiet(e) && !['dead', 'listed', 'relisted'].includes(e.status));
  if (!people.length && !owners.length) return '';
  const row = (x, type) => { const s = quietSuggestions(x, type); return `<li class="row">${type === 'contact' ? `<span class="tier ${tierCls(x.tier)}">${x.tier || '—'}</span>` : '<span class="tag">Expired</span>'}<div class="row-main"><div class="row-t"><button class="namelink" data-act="${type === 'contact' ? 'open-contact' : 'open-expired'}" data-id="${x.id}">${esc(type === 'contact' ? fullName(x) : (x.owner || x.address || 'Owner'))}</button></div><div class="row-s">Gone quiet on ${quietWords(quietList(x))}${s.need.length ? ' · <span class="warn-t">needs ' + esc(s.need[0]) + '</span>' : ''}</div></div><div class="row-act">${s.go.slice(0, 3).join('')}</div></li>`; };
  return `<h2 id="quiet">Gone quiet: try another way</h2><ul class="rows">${[...people.slice(0, 10).map(c => row(c, 'contact')), ...owners.slice(0, 5).map(e => row(e, 'expired'))].join('')}</ul>`;
}
document.addEventListener('click', ev => {
  const a = ev.target.closest('[data-act="quiet-toggle"]'); if (!a) return; const d = a.dataset;
  const x = byId(d.type === 'expired' ? 'expireds' : 'contacts', d.id); if (!x) return;
  const on = !quietOn(x, d.ch); setQuiet(d.type, d.id, d.ch, on);
  toast(on ? `Logged: gone quiet on ${QUIET_CH[d.ch]}. Their tier stays the same` : `Marked back in touch on ${QUIET_CH[d.ch]}`); rerender(); reopenDetail();
});

/* ============================================================
   Lead source: where each person, owner and deal came from, kept from
   first contact through to closing so you can see which source pays.
   ============================================================ */
const LEAD_SOURCES = ['Sphere (SOI)', 'Past client', 'Referral', 'Agent referral', 'Expired listing', 'FISBO', 'Website', 'Open house', 'Facebook', 'Instagram', 'TikTok', 'YouTube', 'Lofty', 'Sierra', 'Zillow or other portal', 'Door knock', 'Sign call', 'Investor', 'Builder', 'Other'];
/* What a record's source reads as, from what it already holds */
function leadSource(x, type) {
  if (!x) return '';
  if (type === 'expired') {
    if (x.leadSrc) return x.leadSrc;
    if (x.source === 'MLS expired' || (!x.source && x.mls)) return 'Expired listing';
    if (x.source === 'Goals page') { const i = (S.intake || []).find(r => r.expId === x.id); return i && i.situation === 'fisbo' ? 'FISBO' : i && i.situation === 'expired' ? 'Expired listing' : 'Website'; }
    return x.source || 'Expired listing';
  }
  if (type === 'deal') {
    if (x.source && !['SOI', 'Expired'].includes(x.source)) return x.source;
    const t = x.srcType === 'contact' ? byId('contacts', x.srcId) : x.srcType === 'expired' ? byId('expireds', x.srcId) : null;
    return t ? leadSource(t, x.srcType) || 'Sphere (SOI)' : (x.source === 'SOI' ? 'Sphere (SOI)' : x.source === 'Expired' ? 'Expired listing' : x.source || '');
  }
  if (x.source === 'Nate SOI' || x.source === 'SOI' || x.source === 'Sphere list') return 'Sphere (SOI)';
  return x.source || (x.pastClient ? 'Past client' : '');
}
const sourceList = () => `<datalist id="leadsrcs">${[...new Set([...LEAD_SOURCES, ...S.contacts.map(c => c.source), ...S.deals.map(d => d.source)].filter(Boolean))].map(s => `<option>${esc(s)}</option>`).join('')}</datalist>`;
/* Goals: what each source has produced */
function sourceReportHtml() {
  const yr = String(new Date().getFullYear()); const rows = new Map();
  const get = k => { k = k || 'Unknown'; if (!rows.has(k)) rows.set(k, { people: 0, owners: 0, open: 0, pending: 0, closed: 0, closedN: 0 }); return rows.get(k); };
  S.contacts.forEach(c => { if (!c.dnc) get(leadSource(c, 'contact')).people++; });
  (S.expireds || []).forEach(e => get(leadSource(e, 'expired')).owners++);
  S.deals.forEach(d => { if (d.stage === 'Lost') return; const r = get(leadSource(d, 'deal')); if (isClosed(d)) { if ((d.closeDate || d.updated || '').startsWith(yr)) { r.closed += dealGCI(d); r.closedN++; } } else { r.open++; if (isPending(d)) r.pending += dealGCI(d); } });
  const list = [...rows.entries()].sort((a, b) => b[1].closed - a[1].closed || b[1].pending - a[1].pending || b[1].open - a[1].open || (b[1].people + b[1].owners) - (a[1].people + a[1].owners));
  return `<h2>Where your business comes from</h2><p class="lede" style="margin:-4px 0 10px">Every person, expired owner and deal keeps its lead source to closing. Set it on any card or deal.</p>
  <div class="tablewrap"><table class="tbl"><thead><tr><th>Lead source</th><th class="n">People</th><th class="n">Expired owners</th><th class="n">Open deals</th><th class="n">Pending GCI</th><th class="n">Closed this year</th></tr></thead><tbody>${list.map(([k, r]) => `<tr><td><b>${esc(k)}</b></td><td class="n">${r.people || ''}</td><td class="n">${r.owners || ''}</td><td class="n">${r.open || ''}</td><td class="n">${r.pending ? fmtK(r.pending) : ''}</td><td class="n">${r.closedN ? `${fmtK(r.closed)} <span class="small muted">(${r.closedN})</span>` : ''}</td></tr>`).join('')}</tbody></table></div>`;
}

/* ============================================================
   Life events: a new baby, a wedding, a new job and the like often come
   before a move. One tap adds one to a person; it shows on their card,
   on Today under Dates this week, and suggests a touch.
   ============================================================ */
const LIFE_EVENTS = {
  baby: { label: 'New baby', touch: 'handnote', say: 'Send a handwritten congratulations note or drop off a small gift. Growing families often need more room.', move: true },
  expecting: { label: 'Expecting', touch: 'text', say: 'Text congratulations. A growing family often starts looking for more space.', move: true },
  engaged: { label: 'Engaged', touch: 'text', say: 'Text congratulations. Couples often buy their first home together after a wedding.', move: true },
  married: { label: 'Married', touch: 'handnote', say: 'Send a congratulations card.', move: true },
  together: { label: 'Moving in together', touch: 'call', say: 'Call to congratulate them and ask whose place they\'re keeping.', move: true },
  divorce: { label: 'Divorce or separation', touch: 'call', say: 'Check in privately and kindly. Only talk about the house if they bring it up.', move: true },
  job: { label: 'New job', touch: 'text', say: 'Text congratulations and ask how the commute is.', move: true },
  promotion: { label: 'Promotion', touch: 'text', say: 'Text congratulations.', move: false },
  relocating: { label: 'Relocating', touch: 'call', say: 'Call: they may need to sell here, buy there, or both. You can refer the other side.', move: true },
  retired: { label: 'Retiring', touch: 'call', say: 'Call to congratulate them. Retirement is a common time to downsize.', move: true },
  emptynest: { label: 'Kids moving out', touch: 'call', say: 'Call to check in. An empty nest is a common time to downsize.', move: true },
  graduation: { label: 'Graduation', touch: 'handnote', say: 'Send a congratulations card. New grads often rent or buy soon.', move: false },
  loss: { label: 'Loss in the family', touch: 'handnote', say: 'Send a handwritten sympathy note. Nothing about real estate.', move: false },
  home: { label: 'Bought a home elsewhere', touch: 'text', say: 'Text congratulations, and ask who helped them so you can learn from it.', move: false }
};
Object.assign(ACT_KINDS, { lifeevent: 'Life event' }); NOT_TOUCH.add('lifeevent');
const lifeList = x => Array.isArray(x && x.life) ? x.life : [];
function addLife(type, id, kind) {
  const x = byId(type === 'expired' ? 'expireds' : 'contacts', id); if (!x || !LIFE_EVENTS[kind]) return;
  x.life = lifeList(x); x.life.unshift({ id: uid(), kind, at: today(), note: '' });
  S.acts.unshift({ id: uid(), at: today(), ts: Date.now(), type, tid: id, kind: 'lifeevent', outcome: '', note: LIFE_EVENTS[kind].label });
  save();
}
/* Has a real touch happened since the event was flagged? */
const lifeTouched = (x, type, ev) => S.acts.some(a => a.type === type && a.tid === x.id && a.at >= ev.at && !NOT_TOUCH.has(a.kind) && a.kind !== 'note');
function lifeTouchBtn(x, type, ev) {
  const L = LIFE_EVENTS[ev.kind] || {}; const ph = okPhones(type, x)[0];
  if (L.touch === 'call' && ph) return `<a class="btn sm pri" href="${telHref(ph)}" data-act="open-log" data-type="${type}" data-id="${x.id}" data-kind="call">Call</a>`;
  if (L.touch === 'text' && ph) return `<a class="btn sm pri" href="${smsHref(ph)}" data-act="open-log" data-type="${type}" data-id="${x.id}" data-kind="text">Text</a>`;
  if (L.touch === 'handnote' || !ph) return `<button class="btn sm pri" data-act="open-log" data-type="${type}" data-id="${x.id}" data-kind="handnote">Log a note sent</button>`;
  return '';
}
function lifeCardHtml(x, type) {
  const evs = lifeList(x);
  return `<h3>Life events</h3>${evs.length ? `<ul class="rows">${evs.map(ev => { const L = LIFE_EVENTS[ev.kind] || { label: ev.kind, say: '' }; const done = lifeTouched(x, type, ev); return `<li class="row"><div class="row-main"><div class="row-t"><b>${esc(L.label)}</b> <span class="small muted">${niceDate(ev.at)}</span>${L.move ? ' <span class="tag acc">Often comes before a move</span>' : ''}${done ? ' <span class="tag good">Touched since</span>' : ''}</div><div class="row-s">${esc(L.say)}</div><input class="sm" data-life-note="${ev.id}" data-type="${type}" data-id="${x.id}" value="${esc(ev.note)}" placeholder="Add a detail (optional)" style="margin-top:4px;width:100%"></div><div class="row-act">${done ? '' : lifeTouchBtn(x, type, ev)}<button class="btn sm ghost" data-act="life-del" data-type="${type}" data-id="${x.id}" data-ev="${ev.id}" aria-label="Remove ${esc(L.label)}">Remove</button></div></li>`; }).join('')}</ul>` : ''}
  <div class="inline small" style="margin-top:6px"><span class="muted">Add one:</span>${Object.entries(LIFE_EVENTS).map(([k, v]) => `<button class="btn sm" data-act="life-add" data-type="${type}" data-id="${x.id}" data-k="${k}">${esc(v.label)}</button>`).join('')}</div>`;
}
/* Today, under Dates this week: life events flagged in the last 14 days with no touch yet, and the one-year mark of past ones */
function lifeDateRows() {
  const t = today(), rows = [];
  const scan = (x, type) => lifeList(x).forEach(ev => {
    const L = LIFE_EVENTS[ev.kind] || { label: ev.kind }; const name = type === 'contact' ? fullName(x) : (x.owner || x.address || 'Owner');
    const open = `<button class="linkb" data-act="${type === 'contact' ? 'open-contact' : 'open-expired'}" data-id="${x.id}">${esc(name)}</button>`;
    const age = daysBetween(ev.at, t);
    if (age <= 14 && !lifeTouched(x, type, ev)) rows.push(`<li><span class="kind k-soi">${esc(L.label)}</span><div>${open}<small>Noted ${age === 0 ? 'today' : niceDate(ev.at)} · ${esc(L.say || '')}</small></div>${lifeTouchBtn(x, type, ev)}</li>`);
    else { const n = nextAnniversary(ev.at); if (n && age > 300 && daysBetween(t, n) <= 7) rows.push(`<li><span class="kind k-soi">${esc(L.label)}</span><div>${open}<small>${niceDate(n)} · a year since. A good reason to reach out.</small></div></li>`); }
  });
  S.contacts.forEach(c => { if (!c.dnc) scan(c, 'contact'); }); (S.expireds || []).forEach(e => scan(e, 'expired'));
  return rows;
}
document.addEventListener('click', ev => {
  const a = ev.target.closest('[data-act]'); if (!a) return; const d = a.dataset;
  if (d.act === 'life-add') { addLife(d.type, d.id, d.k); toast('Added: ' + LIFE_EVENTS[d.k].label); rerender(); reopenDetail(); }
  if (d.act === 'life-del') { const x = byId(d.type === 'expired' ? 'expireds' : 'contacts', d.id); if (x) { x.life = lifeList(x).filter(e => e.id !== d.ev); if (!x.life.length) delete x.life; save(); toast('Removed'); rerender(); reopenDetail(); } }
});
document.addEventListener('change', ev => {
  const el = ev.target.closest('[data-life-note]'); if (!el) return;
  const x = byId(el.dataset.type === 'expired' ? 'expireds' : 'contacts', el.dataset.id); const e = lifeList(x).find(y => y.id === el.dataset.lifeNote); if (e) { e.note = el.value.trim(); save(); toast('Saved'); }
});
