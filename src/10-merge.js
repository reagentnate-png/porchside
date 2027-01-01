/* ============================================================
   Merging two contacts. One record survives ("keep"); the other ("dup")
   is folded into it and removed. History, plans, deals, events, Lofty
   links and pause/wake records all move to the kept person. For details
   that differ you pick which value stays; notes are combined, tags joined.
   ============================================================ */
const MERGE_FIELDS = [['tier', 'Tier'], ['first', 'First name'], ['last', 'Last name'], ['phone', 'Main phone'], ['email', 'Email'], ['address', 'Address'], ['birthday', 'Birthday'], ['purchaseDate', 'Bought their home'], ['homeowner', 'Owns or rents'], ['segment', 'Segment'], ['source', 'Source'], ['closeDate', 'Past client: closed on'], ['tailEnd', 'Referral fee period ends'], ['fb', 'Facebook link'], ['ig', 'Instagram link'], ['loftyId', 'Lofty lead']];
Object.assign(ACT_KINDS, { merged: 'Merged duplicate' }); NOT_TOUCH.add('merged');

const mDigits = p => String(p || '').replace(/\D/g, '').slice(-10);
const mName = s => String(s || '').toLowerCase().normalize('NFKD').replace(/[^a-z]/g, '');
const mBlank = v => v === undefined || v === null || v === '';
function mShow(k, v) {
  if (mBlank(v)) return '<span class="muted">empty</span>';
  if (k === 'homeowner') return v === true ? 'Owns' : v === false ? 'Rents' : esc(String(v));
  if (['birthday', 'purchaseDate', 'closeDate', 'tailEnd'].includes(k)) return esc(fmtBday(v));
  if (k === 'loftyId') return 'Lead #' + esc(String(v));
  return esc(String(v));
}
const mHistory = id => S.acts.filter(a => a.type === 'contact' && a.tid === id).length;

/* Why two records look like the same person ([] if they don't). Shared with the duplicate finder. */
const mTokens = s => String(s || '').toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '').split(/[^a-z]+/).filter(t => t.length > 1);
const mLink = s => { const t = String(s || '').trim().toLowerCase().replace(/^https?:\/\/(www\.|m\.|mobile\.)?/, ''); const id = t.match(/[?&]id=(\d+)/); return (t.replace(/[?#].*$/, '').replace(/\/+$/, '') + (id ? '?id=' + id[1] : '')); };
/* Surname keys: the last word of the last name, with hyphenated parts ("Hill-Boyd" -> hill, boyd), skipping words like Realtor */
const M_STOP = new Set(['realtor', 'realty', 'mi', 'llc', 'inc', 'jr', 'sr', 'ii', 'iii', 'iv', 'real', 'estate', 'homes', 'group', 'the', 'official']);
function mSurnames(last) {
  const words = String(last || '').toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '').split(/\s+/).map(w => w.replace(/[^a-z-]/g, '')).filter(w => w && !M_STOP.has(w.replace(/-/g, '')));
  const lastWord = words[words.length - 1]; return lastWord ? lastWord.split('-').filter(t => t.length > 1 && !M_STOP.has(t)) : [];
}
function dupReasons(c, o) {
  if (!c || !o || c.id === o.id) return [];
  const why = [];
  const ph = new Set(allPhones(c).map(mDigits).filter(p => p.length === 10));
  if (allPhones(o).map(mDigits).some(p => ph.has(p))) why.push('same phone');
  const em = String(c.email || '').trim().toLowerCase(); if (em && String(o.email || '').trim().toLowerCase() === em) why.push('same email');
  if (c.loftyId && String(o.loftyId || '') === String(c.loftyId)) why.push('same Lofty lead');
  if (c.fb && mLink(c.fb) && mLink(c.fb) === mLink(o.fb)) why.push('same Facebook');
  if (c.ig && mLink(c.ig) && mLink(c.ig) === mLink(o.ig)) why.push('same Instagram');
  const fn = mName(c.first), ln = mName(c.last), ofn = mName(o.first), oln = mName(o.last);
  if (fn && ln && fn === ofn && ln === oln) why.push('same name');
  else {
    const f1 = mTokens(c.first)[0], f2 = mTokens(o.first)[0];
    const sameFirst = f1 && f2 && (f1 === f2 || (f1.length > 2 && f2.length > 2 && (f1.startsWith(f2) || f2.startsWith(f1))));
    const lt = new Set(mSurnames(c.last)), olt = mSurnames(o.last);
    if (sameFirst && olt.some(t => lt.has(t))) why.push('similar name');
    else if (sameFirst && why.length && ln && oln && ln !== oln) why.push('same first name, different last name (maybe a maiden or married name)');
    else if (sameFirst && /^\d{4}-\d\d-\d\d$/.test(String(c.birthday || '')) && c.birthday === o.birthday) why.push('same first name and birthday');
  }
  return why;
}
/* People who look like the same person as c */
function likelyDupes(c) {
  const out = [];
  for (const o of S.contacts) { if (o.id === c.id || (typeof isNotDupe === 'function' && isNotDupe(c.id, o.id))) continue; const why = dupReasons(c, o); if (why.length) out.push({ o, why }); }
  return out.sort((a, b) => b.why.length - a.why.length).slice(0, 8);
}

/* Step 1: pick the other record */
function mergePick(id) {
  const c = byId('contacts', id); if (!c) return;
  const sugg = likelyDupes(c);
  const item = (o, why) => `<li class="row"><span class="tier ${tierCls(o.tier)}">${o.tier || '—'}</span><div class="row-main"><div class="row-t">${esc(fullName(o))}${why ? ` <span class="tag acc">${esc(why)}</span>` : ''}</div><div class="row-s">${[...allPhones(o), o.email, o.source].filter(Boolean).map(esc).join(' · ') || '<span class="muted">No phone or email</span>'} · ${mHistory(o.id)} history items</div></div><div class="row-act"><button class="btn sm pri" data-pick="${o.id}">Choose</button></div></li>`;
  const m = modal(`<h2>Merge ${esc(fullName(c))} with…</h2>
  <p class="muted small">Pick the other record for the same person. You'll choose which details to keep on the next step; nothing changes until you confirm.</p>
  ${sugg.length ? `<h3>Likely the same person</h3><ul class="rows">${sugg.map(s => item(s.o, s.why.join(', '))).join('')}</ul>` : ''}
  <label class="f wide" style="margin-top:10px"><span>Search by name, phone or email</span><input id="mq" autocomplete="off" placeholder="Start typing…"></label>
  <ul class="rows" id="mres"></ul>
  <div class="mf"><button class="btn ghost" data-x>Cancel</button></div>`, { wide: true });
  m.querySelector('[data-x]').onclick = closeModal;
  const q = m.querySelector('#mq'), res = m.querySelector('#mres');
  q.oninput = () => {
    const t = q.value.trim().toLowerCase(); if (t.length < 2) { res.innerHTML = ''; return; }
    const d = t.replace(/\D/g, '');
    const hits = S.contacts.filter(o => o.id !== c.id && (fullName(o).toLowerCase().includes(t) || String(o.email || '').toLowerCase().includes(t) || (d.length >= 4 && allPhones(o).some(p => mDigits(p).includes(d))))).slice(0, 12);
    res.innerHTML = hits.length ? hits.map(o => item(o)).join('') : '<li class="empty">No one matches.</li>';
  };
  m.addEventListener('click', e => { const b = e.target.closest('[data-pick]'); if (b) mergeReview(c.id, b.dataset.pick); });
}

/* Which record should survive by default: the one with a tier, then more history */
function mergeDefaultKeep(a, b) {
  const score = c => (c.tier ? TIERS.length - TIERS.indexOf(c.tier) + 10 : 0) + Math.min(mHistory(c.id), 9) / 10 + (c.loftyId ? 0.05 : 0);
  return score(b) > score(a) ? [b, a] : [a, b];
}

/* Step 2: review and choose values */
function mergeReview(idA, idB, swap, after) {
  let [keep, dup] = mergeDefaultKeep(byId('contacts', idA), byId('contacts', idB));
  if (swap) [keep, dup] = [dup, keep];
  const rows = MERGE_FIELDS.filter(([k]) => !(mBlank(keep[k]) && mBlank(dup[k])));
  const differ = rows.filter(([k]) => !mBlank(keep[k]) && !mBlank(dup[k]) && String(keep[k]) !== String(dup[k]));
  const same = rows.filter(r => !differ.includes(r));
  const nA = mHistory(dup.id), plans = S.enroll.filter(x => x.tid === dup.id && x.status === 'active').length, deals = S.deals.filter(d => d.srcType === 'contact' && d.srcId === dup.id).length;
  const m = modal(`<h2>Merge into ${esc(fullName(keep))}</h2>
  <p class="small"><b>${esc(fullName(dup))}</b> will be folded into <b>${esc(fullName(keep))}</b> and removed. <button class="btn sm ghost" data-swap>Keep the other record instead</button></p>
  ${differ.length ? `<h3>Pick what to keep</h3><table class="mtable"><thead><tr><th></th><th>Stays: ${esc(fullName(keep))}<div class="small muted">${esc([keep.tier || 'No tier', keep.source].filter(Boolean).join(' · '))}</div></th><th>Gets removed: ${esc(fullName(dup))}<div class="small muted">${esc([dup.tier || 'No tier', dup.source].filter(Boolean).join(' · '))}</div></th></tr></thead><tbody>${differ.map(([k, l]) => `<tr><th>${l}</th><td><label><input type="radio" name="m_${k}" value="keep" checked> ${mShow(k, keep[k])}</label></td><td><label><input type="radio" name="m_${k}" value="dup"> ${mShow(k, dup[k])}</label></td></tr>`).join('')}</tbody></table>` : '<p class="muted small">No conflicting details.</p>'}
  ${same.length ? `<h3>Kept automatically</h3><div class="small">${same.map(([k, l]) => `<div>${l}: ${mShow(k, mBlank(keep[k]) ? dup[k] : keep[k])}${mBlank(keep[k]) ? ' <span class="muted">(from the other record)</span>' : ''}</div>`).join('')}</div>` : ''}
  <h3>Also moves over</h3><ul class="small">
    <li>${nA} history item${nA === 1 ? '' : 's'} (calls, texts, Lofty activity)</li>
    ${plans ? `<li>${plans} active touch plan${plans === 1 ? '' : 's'}</li>` : ''}${deals ? `<li>${deals} pipeline deal${deals === 1 ? '' : 's'}</li>` : ''}
    ${dup.notes ? '<li>Their notes, added under the kept notes</li>' : ''}${dup.tags ? '<li>Their tags</li>' : ''}
    ${dup.loftyNote && dup.loftyNote.text ? '<li>Their latest Lofty note, if it\'s newer</li>' : ''}
    <li>Event invites and attendance</li>
    ${allPhones(dup).filter(p => !allPhones(keep).map(mDigits).includes(mDigits(p))).length ? '<li>Their phone number' + (allPhones(dup).length > 1 ? 's' : '') + ', as extra numbers on the card</li>' : ''}
    ${differ.some(([k]) => !['tier', 'phone', 'homeowner'].includes(k)) ? '<li>Any detail you don\'t pick is saved in the notes, so nothing is lost</li>' : ''}</ul>
  <p class="small muted">This can't be undone.</p>
  <div class="mf"><button class="btn ghost" data-x>Cancel</button><button class="btn pri" data-y>Merge</button></div>`, { wide: true });
  m.querySelector('[data-x]').onclick = closeModal;
  m.querySelector('[data-swap]').onclick = () => mergeReview(idA, idB, !swap, after);
  m.querySelector('[data-y]').onclick = () => {
    const pick = {}; differ.forEach(([k]) => { const r = m.querySelector(`input[name="m_${k}"]:checked`); pick[k] = r ? r.value : 'keep'; });
    const name = fullName(dup); mergeContacts(keep.id, dup.id, pick); closeModal();
    toast(name === fullName(keep) ? `Merged the duplicate ${name} record` : `Merged ${name} into ${fullName(keep)}`); rerender(); if (typeof after === 'function') after(keep.id); else openContact(keep.id);
  };
}

/* The merge itself. pick[field] = 'keep' | 'dup' for fields where both had values. */
function mergeContacts(keepId, dupId, pick = {}) {
  const keep = byId('contacts', keepId), dup = byId('contacts', dupId);
  if (!keep || !dup || keep === dup) return false;
  const phonesBefore = [...allPhones(keep), ...allPhones(dup)];
  const leftover = [];
  for (const [k, label] of MERGE_FIELDS) {
    if (mBlank(dup[k])) continue;
    const both = !mBlank(keep[k]) && String(keep[k]) !== String(dup[k]);
    const lost = both ? (pick[k] === 'dup' ? keep[k] : dup[k]) : null;
    if (mBlank(keep[k]) || pick[k] === 'dup') keep[k] = dup[k];
    if (both && !['tier', 'phone', 'homeowner'].includes(k)) {
      if (k === 'loftyId') { S.loftyLeadMap = S.loftyLeadMap || {}; S.loftyLeadMap[lost] = keepId; }
      leftover.push(`${label}: ${k === 'loftyId' ? 'Lofty lead #' + lost : ['birthday', 'purchaseDate', 'closeDate', 'tailEnd'].includes(k) ? fmtBday(lost) : lost}`);
    }
  }
  /* Every phone number from both records stays: the picked main phone first, the rest as extra numbers */
  setPhones(keep, [keep.phone, ...phonesBefore]);
  if (mName(keep.first) + mName(keep.last) !== mName(dup.first) + mName(dup.last) && !leftover.some(l => /^(First|Last) name/.test(l))) leftover.push('Also listed as: ' + fullName(dup));
  if (leftover.length) dup.notes = [dup.notes, 'From the merged record (' + today() + '): ' + leftover.join('; ')].filter(x => String(x || '').trim()).join('\n');
  if (dup.notes && String(dup.notes).trim() && !String(keep.notes || '').includes(String(dup.notes).trim())) keep.notes = [keep.notes, dup.notes].filter(x => String(x || '').trim()).join('\n\n');
  /* Numbers from a lookup and their Do Not Call checks move with them */
  if (dup.lookupPhones) keep.lookupPhones = [...new Set([...(keep.lookupPhones || []), ...dup.lookupPhones])];
  if (dup.dncCheck) { const k = keep.dncCheck || {}; keep.dncCheck = { ok: { ...dup.dncCheck.ok, ...k.ok }, hit: { ...dup.dncCheck.hit, ...k.hit } }; }
  const tags = [...new Set([keep.tags, dup.tags].flatMap(t => String(t || '').split(',')).map(t => t.trim()).filter(Boolean))];
  keep.tags = tags.join(', ');
  if (dup.pastClient) keep.pastClient = true;
  if (dup.dnc) keep.dnc = true;
  for (const k of ['lastTouch', 'engaged']) if (dup[k] && (!keep[k] || dup[k] > keep[k])) keep[k] = dup[k];
  if (dup.created && (!keep.created || dup.created < keep.created)) keep.created = dup.created;
  if (!keep.handoff && dup.handoff) for (const k of ['handoff', 'handoffAt', 'paths', 'path', 'timeline', 'units']) if (dup[k] !== undefined) keep[k] = dup[k];
  if (dup.loftyNote && dup.loftyNote.text && (!keep.loftyNote || !keep.loftyNote.text || String(dup.loftyNote.at || '') > String(keep.loftyNote.at || ''))) keep.loftyNote = dup.loftyNote;
  if ((keep.lat == null || keep.lat === '') && dup.lat != null && dup.lat !== '') { keep.lat = dup.lat; keep.lng = dup.lng; }
  if (keep.rhythm || dup.rhythm) { keep.rhythm = Object.assign({}, dup.rhythm || {}, keep.rhythm || {}); for (const b in dup.rhythm || {}) if (dup.rhythm[b] > (keep.rhythm[b] || '')) keep.rhythm[b] = dup.rhythm[b]; }
  /* Paused stays only if both were paused; activity on either record is a sign of life */
  if (keep.paused && !dup.paused) delete keep.paused;

  S.acts.forEach(a => { if (a.type === 'contact' && a.tid === dupId) a.tid = keepId; });
  const seen = new Set(); S.acts = S.acts.filter(a => { if (!a.lcid || a.tid !== keepId) return true; if (seen.has(a.lcid)) return false; seen.add(a.lcid); return true; });
  const activePlans = new Set(S.enroll.filter(x => x.tid === keepId && x.status === 'active').map(x => x.planId));
  S.enroll.forEach(x => { if (x.tid !== dupId) return; if (x.status === 'active' && activePlans.has(x.planId)) x.status = 'stopped'; x.tid = keepId; });
  S.deals.forEach(d => { if (d.srcType === 'contact' && d.srcId === dupId) d.srcId = keepId; });
  (S.events || []).forEach(ev => ['invited', 'rsvp', 'attended'].forEach(f => { if (Array.isArray(ev[f]) && ev[f].includes(dupId)) ev[f] = [...new Set(ev[f].map(i => i === dupId ? keepId : i))]; }));
  (S.wakes || []).forEach(w => { if (w.cid === dupId) w.cid = keepId; });
  (S.loftyFeed || []).forEach(f => { if (f.cid === dupId) { f.cid = keepId; f.name = fullName(keep); } });
  for (const k in S.loftyLeadMap || {}) if (S.loftyLeadMap[k] === dupId) S.loftyLeadMap[k] = keepId;

  S.contacts = S.contacts.filter(x => x.id !== dupId);
  S.acts.unshift({ id: uid(), at: today(), ts: Date.now(), type: 'contact', tid: keepId, kind: 'merged', outcome: '', note: 'Merged in duplicate record: ' + fullName(dup) + [...allPhones(dup), dup.email].filter(Boolean).map(x => ' · ' + x).join('') });
  if (Array.isArray(S.notDupes)) S.notDupes = S.notDupes.filter(k => !k.split('|').includes(dupId));
  if (typeof bumpRhythm === 'function') bumpRhythm();
  save(); return true;
}

document.addEventListener('click', e => {
  const a = e.target.closest('[data-act="merge-contact"]'); if (!a) return;
  e.preventDefault(); e.stopPropagation(); mergePick(a.dataset.id);
}, true);
