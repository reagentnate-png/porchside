/* ============================================================
   Free address look-up from public property records.
   While Porchside is open, it quietly checks people with no address
   against the City of Detroit's free parcel file (owner name and the
   owner's mailing address, as the city publishes them). A match is only
   a suggestion in "Fill in missing info" and on the person's card:
   nothing goes on a card until you tap Use it, and an address you typed
   is never replaced. Each address you take keeps where it came from and
   the date. Name-only matches can be a different person with the same
   name, which is why every one waits for your tap.
   ============================================================ */
const PR_URL = 'https://services2.arcgis.com/qvkbeam7Wirps6zC/ArcGIS/rest/services/parcel_file_current/FeatureServer/0/query';
const PR_SRC = 'Detroit property records';
const PR_RECHECK_DAYS = 90, PR_PER_DAY = 300, PR_GAP_MS = 1500;
function ADDR() { if (!S.addrFind) S.addrFind = { on: true, checked: {}, rows: [], day: '', count: 0 }; return S.addrFind; }
const prTitle = s => String(s || '').toLowerCase().replace(/\b([a-z])/g, m => m.toUpperCase()).replace(/\b(Mi|Ne|Nw|Se|Sw)\b/g, m => m.toUpperCase());
const prClean = s => String(s || '').toUpperCase().replace(/[^A-Z' -]/g, '').replace(/\s+/g, ' ').trim();
/* A name we can look up: a plain first and last name */
function prNameOf(c) {
  const first = prClean(c.first).split(' ')[0], last = prClean(c.last);
  if (!first || !last || first.length < 2 || last.length < 2) return null;
  return { first, last };
}
/* Does a taxpayer line like "SMITH JR, EDWARD M. & ANN" name this person? */
function prOwnerMatches(line, n) {
  const L = String(line || '').toUpperCase(); const i = L.indexOf(',');
  if (i < 0) return false;
  const sur = L.slice(0, i).replace(/\b(JR|SR|II|III|IV)\b\.?/g, '').replace(/[^A-Z' -]/g, '').trim();
  const given = L.slice(i + 1).split(/&| AND /)[0].replace(/[^A-Z' ]/g, ' ').trim().split(/\s+/)[0] || '';
  return sur === n.last && given === n.first;
}
function prAddr(f) {
  const a = f.taxpayer_address, city = f.taxpayer_city, st = f.taxpayer_state, zip = f.taxpayer_zip_code;
  if (!a) return '';
  return `${prTitle(a).replace(/\.$/, '')}${city ? ', ' + prTitle(city) : ''}${st ? ', ' + String(st).toUpperCase() : ''}${zip ? ' ' + String(zip).slice(0, 5) : ''}`;
}
async function prLookup(c) {
  const n = prNameOf(c); if (!n) return { skip: 'name' };
  const like = `${n.last.replace(/'/g, "''")}%, ${n.first.replace(/'/g, "''")}%`;
  const where = `taxpayer_1 LIKE '${like}' OR taxpayer_2 LIKE '${like}'`;
  const q = `${PR_URL}?where=${encodeURIComponent(where)}&outFields=taxpayer_1,taxpayer_2,taxpayer_address,taxpayer_city,taxpayer_state,taxpayer_zip_code,address&returnGeometry=false&resultRecordCount=25&f=json`;
  const r = await fetch(q); if (!r.ok) throw new Error('lookup ' + r.status);
  const j = await r.json(); if (j.error) throw new Error('lookup');
  const hits = (j.features || []).map(x => x.attributes).filter(f => prOwnerMatches(f.taxpayer_1, n) || prOwnerMatches(f.taxpayer_2, n));
  const byAddr = new Map();
  hits.forEach(f => { const v = prAddr(f); if (!v) return; const k = v.toUpperCase(); if (!byAddr.has(k)) byAddr.set(k, { value: v, owns: [] }); byAddr.get(k).owns.push(prTitle(f.address || '')); });
  return { found: [...byAddr.values()] };
}
/* Suggestions that show next to the ones from your own records */
function prRows() {
  if (!S || !S.addrFind) return [];
  return ADDR().rows.filter(r => { const c = byId('contacts', r.cid); return c && !c.address; })
    .map(r => ({ id: r.id, contact_id: r.cid, field: 'address', value: r.value, source: `${PR_SRC} (${r.note})`, local: true }));
}
function prDecide(id, use) {
  const A = ADDR(); const r = A.rows.find(x => x.id === id); if (!r) return;
  const c = byId('contacts', r.cid);
  if (use && c && !c.address) {
    c.address = r.value; c.lat = null; c.lng = null; c.addrSrc = { src: PR_SRC, at: today() };
    logAct('contact', c.id, 'enrich', '', `Mailing address from ${PR_SRC}`);
    A.rows = A.rows.filter(x => x.cid !== r.cid);
  } else A.rows = A.rows.filter(x => x.id !== id);
  save(); toast(use ? 'Added to their card' : 'Dismissed'); rerender(); if (typeof reopenDetail === 'function') reopenDetail();
}
/* Who to check next: no address, not checked lately, closest tier first */
function prQueue() {
  const A = ADDR(); const cut = new Date(Date.now() - PR_RECHECK_DAYS * 864e5).toISOString().slice(0, 10);
  return S.contacts.filter(c => !c.address && !c.archived && prNameOf(c) && !(A.checked[c.id] >= cut) && !A.rows.some(r => r.cid === c.id))
    .sort((a, b) => TIERS.indexOf(a.tier) - TIERS.indexOf(b.tier));
}
let prBusy = false, prFails = 0;
async function prRun(limit) {
  if (prBusy || !S || S.sample || typeof fetch !== 'function') return 0;
  const A = ADDR(); if (!A.on) return 0;
  const day = today(); if (A.day !== day) { A.day = day; A.count = 0; }
  prBusy = true; let done = 0, found = 0;
  try {
    for (const c of prQueue().slice(0, limit || 25)) {
      if (A.count >= PR_PER_DAY || document.hidden) break;
      try {
        const res = await prLookup(c); A.count++; done++; prFails = 0;
        A.checked[c.id] = day;
        (res.found || []).slice(0, 3).forEach((f, i, all) => {
          A.rows.push({ id: 'pr' + uid(), cid: c.id, value: f.value, at: day,
            note: `${all.length > 1 ? `one of ${all.length} owners with this name` : 'owner with this name'}${f.owns[0] ? ', owns ' + f.owns[0] + (f.owns.length > 1 ? ` and ${f.owns.length - 1} more` : '') : ''}` });
          found++;
        });
        if ((res.found || []).length > 3) A.rows = A.rows.filter(r => r.cid !== c.id); /* too common a name to guess */
      } catch (e) { if (++prFails >= 3) break; }
      await new Promise(r => setTimeout(r, PR_GAP_MS));
    }
  } finally { prBusy = false; }
  if (done) { save(); if (found && (route === 'today' || detailOpen)) rerender(); }
  return found;
}
function prStatusHtml() {
  const A = ADDR(); const left = prQueue().length; const checked = Object.keys(A.checked).length;
  return `<p class="small muted" style="margin-top:8px">Free look-up in ${PR_SRC}: ${checked} checked, ${left} to go${A.on ? ' (runs while Porchside is open)' : ' (paused)'}. <button class="linkb" data-act="pr-toggle">${A.on ? 'Pause' : 'Turn on'}</button>${A.on && left ? ` · <button class="linkb" data-act="pr-now">Check 25 now</button>` : ''}</p>`;
}
/* Start quietly a little after Porchside opens, then every few minutes */
setTimeout(() => prRun(25), 20 * 1000);
setInterval(() => { if (!document.hidden) prRun(25); }, 4 * 60 * 1000);
document.addEventListener('click', e => {
  const a = e.target.closest('[data-act="pr-toggle"],[data-act="pr-now"]'); if (!a) return;
  e.preventDefault(); e.stopPropagation();
  if (a.dataset.act === 'pr-toggle') { const A = ADDR(); A.on = !A.on; save(); toast(A.on ? 'Address look-up is on' : 'Address look-up paused'); rerender(); return; }
  toast('Checking 25 people…'); prRun(25).then(n => { toast(n ? `Found ${n} possible address${n === 1 ? '' : 'es'}` : 'No new matches'); rerender(); });
}, true);
