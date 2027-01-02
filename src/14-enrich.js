/* ============================================================
   Filling in missing contact info.
   A weekly helper looks only in your own records (your mail, your Drive
   closing files, your Lofty records) for sphere contacts missing an
   address, phone or email, and leaves what it finds in the table
   contact_suggestions with where it found it. Nothing changes on a card
   until you tap Use it. Anyone still missing info is on one list you can
   look up yourself and type in.
   ============================================================ */
Object.assign(ACT_KINDS, { enrich: 'Filled in contact info' }); NOT_TOUCH.add('enrich');
const ENRICH_FIELDS = { address: 'Mailing address', phone: 'Phone', email: 'Email' };
let enrichList = [], enrichAt = 0, enrichBusy = false;
function enrichPull(force) {
  if (enrichBusy || typeof sb === 'undefined' || !sb || typeof me === 'undefined' || !me || !S || S.sample) return;
  if (!force && Date.now() - enrichAt < 5 * 60 * 1000) return;
  enrichBusy = true;
  sb.from('contact_suggestions').select('id, contact_id, field, value, source, found_at').eq('status', 'open').order('found_at')
    .then(({ data, error }) => { enrichAt = Date.now(); if (!error && data) { enrichList = data.filter(r => byId('contacts', r.contact_id)); if (route === 'today' || detailOpen) { rerender(); if (detailOpen && typeof reopenDetail === 'function') reopenDetail(); } } })
    .catch(() => { enrichAt = Date.now(); })
    .finally(() => { enrichBusy = false; });
}
/* What people sent in themselves goes first */
const enrichSent = r => /^your address form/.test(r.source || '');
const enrichAll = () => enrichList.filter(enrichSent).concat(enrichList.filter(r => !enrichSent(r)), typeof prRows === 'function' ? prRows() : []);
const enrichFor = id => enrichAll().filter(r => r.contact_id === id);
async function enrichDecide(rowId, use) {
  if (String(rowId).startsWith('pr') && typeof prDecide === 'function') { prDecide(rowId, use); return; }
  const r = enrichList.find(x => x.id === rowId); if (!r) return;
  const c = byId('contacts', r.contact_id);
  if (use && c) {
    const v = r.field === 'phone' ? normPhone(r.value) : String(r.value).trim();
    c[r.field] = v; logAct('contact', c.id, 'enrich', '', `${ENRICH_FIELDS[r.field]} from ${r.source}`); save();
  }
  enrichList = enrichList.filter(x => x.id !== rowId);
  try { await sb.from('contact_suggestions').update({ status: use ? 'approved' : 'dismissed', decided_at: new Date().toISOString() }).eq('id', rowId); } catch (e) {}
  toast(use ? 'Added to their card' : 'Dismissed'); rerender(); if (typeof reopenDetail === 'function') reopenDetail();
}
function enrichRow(r) {
  const c = byId('contacts', r.contact_id) || {}; const has = c[r.field], both = r.field === 'phone' && enrichSent(r);
  return `<li class="row"><div class="row-main"><div class="row-t"><button class="namelink" data-act="open-contact" data-id="${esc(r.contact_id)}">${esc(fullName(c))}</button> · ${ENRICH_FIELDS[r.field]}: <b>${esc(r.value)}</b></div><div class="row-s">${/^Tracerfy/.test(r.source || '') ? 'Looked up with' : enrichSent(r) ? 'Sent on' : 'Found in'} ${esc(r.source)}${has ? ` · ${both ? 'keeps' : 'replaces'} ${esc(has)}` : ''}</div></div><div class="row-act"><button class="btn sm pri" data-act="enrich-use" data-id="${esc(r.id)}">${has && !both ? 'Replace' : 'Use it'}</button><button class="btn sm ghost" data-act="enrich-skip" data-id="${esc(r.id)}">Dismiss</button></div></li>`;
}
/* Who in your sphere is still missing a mailing address or phone, closest tier first */
function missingInfo() {
  return activeSOI().filter(c => !c.address || !c.phone)
    .sort((a, b) => TIERS.indexOf(a.tier) - TIERS.indexOf(b.tier) || (b.pastClient ? 1 : 0) - (a.pastClient ? 1 : 0) || fullName(a).localeCompare(fullName(b)));
}
function enrichTodaySection() {
  setTimeout(() => enrichPull(false), 0);
  const all = enrichAll(); const open = all.slice(0, 10);
  const miss = missingInfo(); const close = miss.filter(c => c.tier !== '3rd+').length;
  if (!open.length && !close) return '';
  return `<h2 id="enrich">Fill in missing info</h2>${open.length ? `<p class="small muted" style="margin:-4px 0 8px">Found in your own records and free public property records. A public record can be someone else with the same name, so nothing goes on a card until you tap.${all.length > open.length ? ` Showing 10 of ${all.length}.` : ''}</p>${typeof enrichBatchButton === 'function' ? enrichBatchButton() : ''}<ul class="rows">${open.map(enrichRow).join('')}</ul>` : ''}
  ${close ? `<p class="small" style="margin-top:8px">${close === 1 ? '1 person' : close + ' people'} in your 1st and 2nd tiers still ${close === 1 ? 'has' : 'have'} no address or phone. <button class="linkb" data-act="enrich-missing">See who</button></p>` : ''}${typeof prStatusHtml === 'function' ? prStatusHtml() : ''}`;
}
function enrichCardHtml(c) {
  setTimeout(() => enrichPull(false), 0);
  const rows = enrichFor(c.id); if (!rows.length) return '';
  return `<div class="callout" style="margin-bottom:12px"><b>Possible address found</b><ul class="rows" style="margin-top:6px">${rows.map(enrichRow).join('')}</ul></div>`;
}
function enrichMissingModal() {
  const miss = missingInfo(); const list = miss.filter(c => c.tier !== '3rd+'); const rest = miss.length - list.length;
  const m = modal(`<h2>Still missing info</h2><p class="small muted">Your 1st and 2nd tier people with no mailing address or no phone. Porchside checks free public property records for addresses on its own; type anything you find yourself on their card.${rest ? ` ${rest} more in your 3rd+ tier are left off.` : ''}</p>${typeof prStatusHtml === 'function' ? prStatusHtml() : ''}
  <ul class="rows">${list.slice(0, 100).map(c => `<li class="row"><span class="tier ${tierCls(c.tier)}">${c.tier}</span><div class="row-main"><div class="row-t"><button class="namelink" data-act="open-contact" data-id="${c.id}">${esc(fullName(c))}</button></div><div class="row-s">Missing ${[!c.address && 'address', !c.phone && 'phone'].filter(Boolean).join(' and ')}</div></div></li>`).join('')}</ul>
  <div class="mf"><button class="btn" data-copy>Copy names</button><button class="btn pri" data-x>Close</button></div>`, { wide: true });
  m.querySelector('[data-x]').onclick = closeModal;
  m.querySelector('[data-copy]').onclick = () => { const t = list.map(fullName).join('\n'); (navigator.clipboard ? navigator.clipboard.writeText(t) : Promise.reject()).then(() => toast(`Copied ${list.length} names`), () => toast('Could not copy')); };
}
document.addEventListener('click', e => {
  const a = e.target.closest('[data-act="enrich-use"],[data-act="enrich-skip"],[data-act="enrich-missing"]'); if (!a) return;
  e.preventDefault(); e.stopPropagation();
  if (a.dataset.act === 'enrich-missing') { enrichMissingModal(); return; }
  enrichDecide(a.dataset.id, a.dataset.act === 'enrich-use');
}, true);
