/* ============================================================
   Settings, CSV import with column matching, backup, events, init
   ============================================================ */
views.settings = (main) => {
  const s = S.settings;
  main.innerHTML = `<div class="pad"><div class="head"><div><div class="eyebrow">Settings & import</div><h1>Your data, your browser</h1><p class="lede">Everything you enter stays in this browser on this device. Nothing is uploaded. Export a backup regularly, and use it to move your data to another computer.</p></div></div>
  ${S.sample ? `<div class="callout warn"><b>You're looking at sample data.</b> Every name, address and phone number here is invented. When you're ready, clear it and import your own.<div class="inline" style="margin-top:8px"><button class="btn sm danger" data-act="clear-sample">Clear sample data and start fresh</button></div></div>` : ''}
  <div class="cols2" style="margin-top:14px">
   <div class="card"><h3>Import your sphere</h3><p class="small muted">A CSV export of your SOI spreadsheet (in Google Sheets: File → Download → CSV). Columns like First Name, Last Name, Phone Number, Birthday, Source, Tags, Facebook Profile, Instagram Profile and Connection Tier are matched automatically.</p><div class="inline" style="margin-top:8px"><button class="btn pri" data-act="import" data-kind="soi">Import SOI CSV</button><button class="btn" data-act="export-contacts">Export contacts CSV</button></div></div>
   <div class="card"><h3>Lofty</h3><p class="small muted">Export your sphere with Lofty tags (Homeowner or Renter, Path and stage, Timeline) and import it into Lofty's People. The SOI and Tier tags are left off, because they start your SOI mail plans in Lofty: add them there yourself once someone is warmed up. Importing a Lofty export here still reads SOI and Tier tags back.</p><div class="inline" style="margin-top:8px"><button class="btn pri" data-act="export-lofty">Export for Lofty</button><button class="btn" data-act="import" data-kind="soi">Import a Lofty export</button></div></div>
   ${loftyRelayCard()}
   ${integrationsCard()}
   ${lookCard()}
   <div class="card"><h3>Import expired listings</h3><p class="small muted">An MLS expired hot sheet exported as CSV, or a REDX / Vulcan7 / Landvoice export. Address, owner, phone, list price, days on market and expiration date are matched automatically. Duplicates (same address or MLS #) update the existing record instead of adding a second one.</p><div class="inline" style="margin-top:8px"><button class="btn pri" data-act="import" data-kind="expired">Import expireds CSV</button><button class="btn" data-act="export-expireds">Export expireds CSV</button></div></div>
   <div class="card"><h3>You</h3><div class="grid2">${[['agent', 'Your name (used in scripts)'], ['brokerage', 'Brokerage'], ['phone', 'Your phone']].map(([k, l]) => `<label class="f"><span>${l}</span><input data-setting="${k}" value="${esc(s[k])}"></label>`).join('')}<label class="f"><span>Theme</span><select data-setting="theme"><option value="light"${s.theme === 'light' ? ' selected' : ''}>Light</option><option value="dark"${s.theme === 'dark' ? ' selected' : ''}>Dark</option></select></label></div>
    <h3>Route start point</h3><div class="grid3"><label class="f"><span>Label</span><input data-home="label" value="${esc(s.home.label)}"></label><label class="f"><span>Latitude</span><input data-home="lat" value="${s.home.lat}"></label><label class="f"><span>Longitude</span><input data-home="lng" value="${s.home.lng}"></label></div><p class="small muted">Tip: right-click your office in Google Maps to copy its coordinates.</p></div>
   <div class="card"><h3>Backup</h3><p class="small muted">A backup file holds everything: contacts, expireds, deals, plans, activity and settings.</p><div class="inline" style="margin-top:8px"><button class="btn pri" data-act="backup">Download backup</button><label class="btn">Restore a backup<input type="file" id="restore" accept=".json,application/json" hidden></label></div>
    <h3>Privacy</h3><p class="small muted">Map tiles come from OpenStreetMap. "Place addresses on the map" sends each address (not names or phone numbers) to OpenStreetMap's free lookup service, one per second. Call and text buttons open your phone's own apps.</p>
    <h3>Danger zone</h3><button class="btn sm ghost" data-act="wipe">Erase everything in this browser</button></div>
  </div>
  <p class="small muted" style="margin-top:16px">Porchside · ${S.contacts.length} contacts · ${S.expireds.length} expireds · ${S.deals.length} deals · ${S.acts.length} logged touches</p></div>`;
  $$('[data-setting]').forEach(i => i.onchange = () => { s[i.dataset.setting] = i.value; save(); toast('Saved'); if (i.dataset.setting === 'theme') render(); });
  $$('[data-home]').forEach(i => i.onchange = () => { const k = i.dataset.home; s.home[k] = k === 'label' ? i.value : +i.value || s.home[k]; save(); toast('Saved'); });
  $('#restore').onchange = e => { const f = e.target.files[0]; if (!f) return; f.text().then(t => { try { const d = JSON.parse(t); if (!d.v || !Array.isArray(d.contacts)) throw 0; /* Stakeout Residential backups work too */ confirmBox(`Replace everything here with this backup (${d.contacts.length} contacts, ${(d.expireds || []).length} expireds)?`, 'Restore', () => { S = d; save(); load(); toast('Backup restored'); render(); }); } catch (x) { toast('That file is not a Porchside backup'); } }); };
};

/* ---------- import with column matching ---------- */
const FIELDS = {
  soi: { first: 'First name', last: 'Last name', name: 'Full name (split it)', purchaseDate: 'Home purchase date', closeDate: 'Closed with me (date)', phone: 'Phone', email: 'Email', address: 'Address', birthday: 'Birthday', tier: 'Connection tier', source: 'Source', tags: 'Tags', segment: 'Segment', fb: 'Facebook link', ig: 'Instagram link', notes: 'Notes', homeowner: 'Lead type / owns or rents' },
  expired: { address: 'Address (several columns are joined)', city: 'City', zip: 'ZIP', mls: 'MLS #', owner: 'Owner name', phone: 'Phone (a 2nd becomes alt phone)', email: 'Email', price: 'List price', dom: 'Days on market', expDate: 'Expiration date', beds: 'Beds', baths: 'Baths', sqft: 'Square feet', listAgent: 'Listing brokerage / agent', lat: 'Latitude', lng: 'Longitude', notes: 'Notes' }
};
function guessField(kind, h) {
  h = h.toLowerCase().trim();
  const rules = kind === 'soi' ? [[/purchase|bought/, 'purchaseDate'], [/clos(e|ed|ing) date/, 'closeDate'], [/^first/, 'first'], [/^last/, 'last'], [/^(full )?name$|^contact$/, 'name'], [/connection tier|^tier/, 'tier'], [/facebook/, 'fb'], [/instagram/, 'ig'], [/e-?mail/, 'email'], [/phone|mobile|cell/, 'phone'], [/birth/, 'birthday'], [/mailing address|^address|street|property address/, 'address'], [/source/, 'source'], [/tag/, 'tags'], [/segment/, 'segment'], [/lead type/, 'homeowner'], [/note/, 'notes']]
    : [[/^(full |property |street )?address$|^street( number| no\.?| #)?$|street (name|suffix|dir)|^unit|addr/, 'address'], [/^city|municipality/, 'city'], [/zip|postal/, 'zip'], [/mls|listing ?(id|#|num)/, 'mls'], [/owner|seller|first name|last name|^name/, 'owner'], [/phone|mobile|cell|landline/, 'phone'], [/e-?mail/, 'email'], [/(list|original|current).*price|^price/, 'price'], [/^c?dom$|days on/, 'dom'], [/expir|off.?market|status date|withdrawn|cancel/, 'expDate'], [/bed/, 'beds'], [/bath/, 'baths'], [/sq.?f|square/, 'sqft'], [/list(ing)? ?(agent|office)|brokerage/, 'listAgent'], [/^lat/, 'lat'], [/^(lng|lon)/, 'lng'], [/remark|note/, 'notes']];
  for (const [re, f] of rules) if (re.test(h)) return f;
  return '';
}
function importFlow(kind) {
  const b = modal(`<h2>Import ${kind === 'soi' ? 'your sphere' : 'expired listings'}</h2><p class="muted">Pick a CSV file. You'll check how the columns match before anything is added.</p><div class="drop" id="drop" style="margin-top:12px"><b>Drop a CSV here or click to choose</b><span>.csv or tab-separated .txt</span><input type="file" id="csvf" accept=".csv,.txt,text/csv"></div><div class="mf"><button class="btn" data-x>Cancel</button></div>`, { wide: true });
  b.querySelector('[data-x]').onclick = closeModal;
  const drop = $('#drop'); drop.ondragover = e => { e.preventDefault(); drop.classList.add('over'); }; drop.ondragleave = () => drop.classList.remove('over');
  const go2 = f => f && f.text().then(t => mapStep(kind, f.name, parseCSV(t)));
  drop.ondrop = e => { e.preventDefault(); go2(e.dataTransfer.files[0]); };
  $('#csvf').onchange = e => go2(e.target.files[0]);
}
function mapStep(kind, fname, rows) {
  if (rows.length < 2) { toast('That file has no data rows'); return; }
  // find the header row: first row with 3+ non-empty cells
  let hi = rows.findIndex(r => r.filter(x => String(x).trim()).length >= 2); if (hi < 0) hi = 0;
  const head = rows[hi].map(h => String(h).trim()); const data = rows.slice(hi + 1).filter(r => r.some(x => String(x).trim()));
  const map = head.map(h => guessField(kind, h));
  if (kind === 'soi') { const first = map.indexOf('address'); map.forEach((f, i) => { if (f === 'address' && i !== first) map[i] = ''; }); } // keep one address column (e.g. Mailing, not Property)
  const F = FIELDS[kind];
  const sample = data.slice(0, 2);
  const b = modal(`<h2>Match columns · ${esc(fname)}</h2><p class="muted">${data.length} rows found. Check each column goes to the right field, or leave it as "Skip".</p>
  <div style="margin-top:10px">${head.map((h, i) => `<div class="maprow"><b>${esc(h || 'Column ' + (i + 1))}</b><select data-col="${i}"><option value="">Skip</option>${Object.entries(F).map(([k, v]) => `<option value="${k}"${map[i] === k ? ' selected' : ''}>${v}</option>`).join('')}</select><span class="small muted" style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${sample.map(r => esc(r[i] || '')).filter(Boolean).join(' · ')}</span></div>`).join('')}</div>
  ${kind === 'soi' ? `<div class="grid2" style="margin-top:12px"><label class="f"><span>Tier for rows without one</span><select id="deftier"><option value="">Leave blank (sort later)</option><option>1st</option><option>2nd</option><option>3rd+</option></select></label><label class="f"><span>Source for rows without one</span><input id="defsrc" value="Nate SOI"></label></div>` : `<div class="grid2" style="margin-top:12px"><label class="f"><span>Expiration date for rows without one</span><input type="date" id="defexp" value="${today()}"></label><label class="f"><span>Start a plan on new expireds</span><select id="defplan"><option value="">No</option>${S.plans.filter(p => p.audience !== 'contact').map((p, i) => `<option value="${p.id}"${i === 0 ? ' selected' : ''}>${esc(p.name)}</option>`).join('')}</select></label></div>`}
  ${S.sample ? `<label class="check small" style="margin-top:6px"><input type="checkbox" id="dropsample" checked> Remove the sample data first</label>` : ''}
  <div class="mf"><button class="btn" data-x>Cancel</button><button class="btn pri" id="doimp">Import ${data.length} rows</button></div>`, { wide: true });
  b.querySelector('[data-x]').onclick = closeModal;
  $('#doimp').onclick = () => {
    const cols = $$('[data-col]').map(s => s.value);
    if (kind === 'soi' && !cols.includes('first') && !cols.includes('name')) { toast('Match a column to First name or Full name'); return; }
    if (kind === 'expired' && !cols.includes('address')) { toast('Match at least one column to Address'); return; }
    if ($('#dropsample') && $('#dropsample').checked) wipeSample();
    const res = kind === 'soi' ? importSOI(data, cols, $('#deftier').value, $('#defsrc').value.trim()) : importExpired(data, cols, $('#defexp').value, $('#defplan').value);
    closeModal(); save(); render();
    modal(`<h2>Import finished</h2><p>${res.added} added, ${res.updated} updated${res.skipped ? `, ${res.skipped} skipped (no ${kind === 'soi' ? 'name' : 'address'})` : ''}.</p>${kind === 'soi' && res.untiered ? `<p class="small" style="margin-top:6px">${res.untiered} people have no tier yet. Filter by "No tier" on the Sphere tab to sort them.</p>` : ''}<div class="mf"><button class="btn pri" data-x>Done</button></div>`).querySelector('[data-x]').onclick = closeModal;
  };
}
function rowObj(r, cols) {
  const o = {}; cols.forEach((f, i) => { if (!f) return; const v = String(r[i] ?? '').trim(); if (!v) return; if (f === 'phone' && o.phone) { o.phone2 = o.phone2 ? o.phone2 + ' / ' + v : v; return; } o[f] = o[f] ? o[f] + ' ' + v : v; }); return o;
}
function importSOI(data, cols, defTier, defSrc) {
  let added = 0, updated = 0, skipped = 0, untiered = 0;
  const keyOf = c => (c.fb && 'fb:' + c.fb.toLowerCase().replace(/\/$/, '')) || (c.ig && 'ig:' + c.ig.toLowerCase().replace(/\/$/, '')) || (c.email && 'em:' + c.email.toLowerCase()) || (c.phone && 'ph:' + c.phone.replace(/\D/g, '').slice(-10)) || ('nm:' + fullName(c).toLowerCase());
  const idx = new Map(); S.contacts.forEach(c => idx.set(keyOf(c), c));
  for (const r of data) {
    const o = rowObj(r, cols);
    if (o.name && !o.first) { const p = o.name.split(/\s+/); o.first = p.shift(); o.last = p.join(' '); }
    if (!o.first && !o.last) { skipped++; continue; }
    const t = (o.tier || '').toLowerCase(); o.tier = /^1/.test(t) ? '1st' : /^2/.test(t) ? '2nd' : /^3/.test(t) ? '3rd+' : defTier;
    if (o.birthday) o.birthday = normDate(o.birthday);
    { const ph = [...splitPhones(o.phone), ...splitPhones(o.phone2)]; delete o.phone2; delete o.phone; if (ph.length) { o.phone = ph[0]; if (ph.length > 1) o.phones = ph.slice(1); } }
    if (o.homeowner) { const h = o.homeowner.toLowerCase(); o.homeowner = /homeowner|owner|seller|landlord/.test(h) ? true : /rent/.test(h) ? false : null; }
    if (!o.source) o.source = defSrc;
    if (o.purchaseDate) o.purchaseDate = normDate(o.purchaseDate); if (o.closeDate) { o.closeDate = normDate(o.closeDate); o.pastClient = true; }
    applyLoftyTags(o);
    const c = { id: uid(), first: '', last: '', phone: '', email: '', address: '', tier: '', source: '', tags: '', segment: '', fb: '', ig: '', notes: '', birthday: '', lastTouch: '', homeowner: null, lat: null, lng: null, created: today(), ...o };
    c.first = String(c.first).trim(); c.last = String(c.last || '').trim(); delete c.name; delete c.phone2;
    const k = keyOf(c); const ex = idx.get(k);
    if (ex) { for (const f in o) if (o[f] !== '' && o[f] != null && !['name', 'phone2', 'phone', 'phones'].includes(f)) ex[f] = c[f]; if (o.phone) setPhones(ex, [o.phone, ...allPhones(ex), ...(o.phones || [])]); updated++; }
    else { S.contacts.push(c); idx.set(k, c); added++; if (!c.tier) untiered++; }
  }
  return { added, updated, skipped, untiered };
}
function importExpired(data, cols, defExp, planId) {
  let added = 0, updated = 0, skipped = 0; const newIds = [];
  const keyOf = e => (e.mls && 'mls:' + e.mls) || 'ad:' + normAddr(e.address) + (e.zip || '');
  const idx = new Map(); S.expireds.forEach(e => { idx.set(keyOf(e), e); idx.set('ad:' + normAddr(e.address) + (e.zip || ''), e); });
  for (const r of data) {
    const o = rowObj(r, cols); if (!o.address) { skipped++; continue; }
    if (o.price) o.price = +String(o.price).replace(/[^\d.]/g, '') || 0; if (o.dom) o.dom = +String(o.dom).replace(/[^\d]/g, '') || 0;
    if (o.expDate) o.expDate = normDate(o.expDate); { const ph = [...splitPhones(o.phone), ...splitPhones(o.phone2)]; delete o.phone2; delete o.phone; if (ph.length) { o.phone = ph[0]; if (ph.length > 1) o.phones = ph.slice(1); } }
    if (o.lat) o.lat = +o.lat || null; if (o.lng) o.lng = +o.lng || null; if (o.zip) o.zip = String(o.zip).slice(0, 5);
    const ex = idx.get(keyOf(o)) || idx.get('ad:' + normAddr(o.address) + (o.zip || ''));
    if (ex) { const ph = o.phone ? [o.phone, ...allPhones(ex), ...(o.phones || [])] : null; Object.assign(ex, o); if (ph) setPhones(ex, ph); updated++; continue; }
    const e = { id: uid(), city: '', zip: '', mls: '', owner: '', phone: '', email: '', price: 0, dom: 0, expDate: defExp || today(), listAgent: '', lat: null, lng: null, status: 'new', attempts: 0, lastTouch: '', notes: '', created: today(), ...o };
    S.expireds.push(e); idx.set(keyOf(e), e); newIds.push(e.id); added++;
  }
  if (planId && newIds.length) enroll(planId, 'expired', newIds);
  return { added, updated, skipped };
}
/* Read Lofty tags (from a Lofty export) into Porchside fields */
function applyLoftyTags(o) {
  const tags = String(o.tags || '').split(/[,;|]/).map(x => x.trim()).filter(Boolean); if (!tags.length) return;
  const has = t => tags.some(x => x.toLowerCase() === t.toLowerCase());
  if (!o.tier) { if (has('Tier-A')) o.tier = '1st'; else if (has('Tier-B')) o.tier = '2nd'; else if (has('Tier-C')) o.tier = '3rd+'; }
  if (has('Homeowner')) o.homeowner = true; else if (has('Renter')) o.homeowner = false;
  if (has('Past Client')) o.pastClient = true; if (has('Nurture-Paused')) o.dnc = true;
  const paths = Object.keys(PATHS).filter(p => has('Path-' + PATHS[p])); if (paths.length) { o.paths = paths; o.path = paths[0]; o.handoff = 'done'; o.handoffAt = today(); }
  const st = tags.filter(x => /^(Seller|Buyer|Investor)-/i.test(x)); if (st.length) { o.stages = st; o.stage = st[0]; }
  const tl = tags.find(x => /^Timeline-/i.test(x)); if (tl) o.timeline = tl.replace(/^Timeline-/i, '');
  o.tags = tags.filter(x => !/^(SOI|Tier-[ABC]|Homeowner|Renter|Path-.*|(Seller|Buyer|Investor)-.*|Timeline-.*)$/i.test(x)).join(', ');
}
function exportLofty(list) {
  download('lofty-import-' + today() + '.csv', toCSV([['First Name', 'Last Name', 'Email', 'Phone', 'Mailing Address', 'Birthday', 'Home Purchase Date', 'Source', 'Tags'], ...list.map(c => [c.first, c.last, c.email, c.phone, c.address, fmtBday(c.birthday), fmtBday(c.purchaseDate), c.source, [...loftyTags(c), ...String(c.tags || '').split(',').map(x => x.trim()).filter(Boolean)].join(', ')])]));
}
function wipeSample() {
  const keepPlans = S.plans; S.contacts = []; S.expireds = []; S.deals = []; S.acts = []; S.enroll = []; S.events = []; S.plans = keepPlans; S.sample = false; S.settings.rhythmStart = today(); bumpRhythm(); save();
}

/* ---------- click handling ---------- */
document.addEventListener('click', e => {
  const a = e.target.closest('[data-act]'); if (!a) return;
  if ((a.tagName === 'TR' || a.classList.contains('bcard')) && e.target.closest('[data-stop],a,button,select,input') && e.target.closest('[data-stop],a,button,select,input') !== a) return;
  const d = a.dataset; const act = d.act;
  switch (act) {
    case 'go': go(d.to); break;
    case 'close-drawer': closeDrawer(); detailOpen = null; break;
    case 'open-contact': openContact(d.id); break;
    case 'open-expired': openExpired(d.id); break;
    case 'open-log': setTimeout(() => openLogModal(d.type, d.id, d.kind), 400); break;
    case 'quicklog': doQuickLog(a); break;
    case 'add-contact': addContactForm(); break;
    case 'add-expired': addExpiredForm(); break;
    case 'add-deal': dealForm(); break;
    case 'edit-deal': dealForm(d.id); break;
    case 'pipe-type': pipeType = d.t; rerender(); break;
    case 'import': importFlow(d.kind); break;
    case 'toggle-dnc': { const c = byId('contacts', d.id); c.dnc = !c.dnc; save(); openContact(c.id); rerender(); break; }
    case 'del-contact': { const c = byId('contacts', d.id); confirmBox(`Delete ${esc(fullName(c))} and their history?`, 'Delete', () => { S.contacts = S.contacts.filter(x => x.id !== d.id); S.enroll = S.enroll.filter(x => x.tid !== d.id); S.acts = S.acts.filter(x => x.tid !== d.id); save(); closeDrawer(); toast('Deleted'); rerender(); }); break; }
    case 'del-expired': { confirmBox('Delete this expired listing and its history?', 'Delete', () => { S.expireds = S.expireds.filter(x => x.id !== d.id); S.enroll = S.enroll.filter(x => x.tid !== d.id); S.acts = S.acts.filter(x => x.tid !== d.id); save(); closeDrawer(); toast('Deleted'); rerender(); }); break; }
    case 'exp-to-deal': { const x = byId('expireds', d.id); ensureDealFromExpired(x); x.status = 'appt'; save(); toast('Added to pipeline'); openExpired(x.id); rerender(); break; }
    case 'enroll-one': { const p = $('#planpick').value; if (!p) { toast('Pick a plan first'); break; } enroll(p, d.type, [d.id]); toast('Plan started'); reopenDetail(); rerender(); break; }
    case 'unenroll': { const en = byId('enroll', d.id); if (en) en.status = 'stopped'; save(); reopenDetail(); rerender(); break; }
    case 'step-done': { const en = byId('enroll', d.id); if (en) { completeStep(en); toast('Step done'); } reopenDetail(); rerender(); break; }
    case 'show-step': { const en = byId('enroll', d.id); const p = byId('plans', en.planId); const st = p.steps[en.next || 0]; const tg = target(en.type, en.tid); const body = mergeText(st.body, en.type, en.tid);
      const m = modal(`<div class="eyebrow">${esc(p.name)} · day ${st.day}</div><h2>${esc(st.title)}</h2><p class="muted" style="margin-bottom:8px">${esc(targetName(en.type, en.tid))}${tg && tg.phone ? ' · ' + esc(tg.phone) : ''}</p><div class="script">${esc(body)}</div><div class="mf"><button class="btn" data-copy>Copy</button>${tg && okPhones(en.type, tg)[0] ? `<a class="btn" href="${st.kind === 'text' ? smsHref(okPhones(en.type, tg)[0], body) : telHref(okPhones(en.type, tg)[0])}">${st.kind === 'text' ? 'Open in Messages' : 'Call'}</a>` : ''}<button class="btn" data-open>Open record</button><button class="btn pri" data-done>Mark done</button></div>`);
      m.querySelector('[data-copy]').onclick = () => { navigator.clipboard && navigator.clipboard.writeText(body); toast('Copied'); };
      m.querySelector('[data-open]').onclick = () => { closeModal(); (en.type === 'contact' ? openContact : openExpired)(en.tid); };
      m.querySelector('[data-done]').onclick = () => { completeStep(en); closeModal(); toast('Step done'); rerender(); }; break; }
    case 'start-blitz': { const p = S.plans.find(x => x.audience === 'expired'); if (!p) { toast('Create an expired plan first'); break; } enroll(p.id, 'expired', [d.id]); toast('Started ' + p.name); rerender(); break; }
    case 'soi-tier': soiUI.tier = d.t; soiUI.limit = 150; if (route !== 'soi') go('soi'); else rerender(); break;
    case 'soi-due': soiUI.due = !soiUI.due; rerender(); break;
    case 'soi-more': soiUI.limit += 300; drawSoiTable(); break;
    case 'soi-bulk-clear': soiUI.sel.clear(); drawSoiTable(); break;
    case 'soi-bulk-map': addStops('contact', [...soiUI.sel]); go('map'); break;
    case 'soi-bulk-export': exportContacts(S.contacts.filter(c => soiUI.sel.has(c.id))); break;
    case 'exp-st': expUI.st = d.s; if (route !== 'expireds') go('expireds'); else rerender(); break;
    case 'exp-phone': expUI.phone = !expUI.phone; rerender(); break;
    case 'exp-clear': expUI.sel.clear(); drawExpTable(); break;
    case 'exp-route': addStops('expired', [...expUI.sel]); go('map'); break;
    case 'exp-export': exportExpireds(S.expireds.filter(x => expUI.sel.has(x.id))); break;
    case 'exp-del': confirmBox(`Delete ${expUI.sel.size} expired listings and their history?`, 'Delete', () => { S.expireds = S.expireds.filter(x => !expUI.sel.has(x.id)); S.enroll = S.enroll.filter(x => !expUI.sel.has(x.tid)); S.acts = S.acts.filter(x => !expUI.sel.has(x.tid)); expUI.sel.clear(); save(); rerender(); }); break;
    case 'geocode': geocodeMissing(); break;
    case 'route-quick': { const q = d.q; if (q === 'newexp') addStops('expired', S.expireds.filter(x => x.status === 'new' && x.lat).sort((a, b) => expScore(b) - expScore(a)).slice(0, 20).map(x => x.id)); if (q === 't1') addStops('contact', activeSOI().filter(c => c.tier === '1st' && c.lat).map(c => c.id)); if (q === 'due') addStops('contact', activeSOI().filter(c => c.lat && overdueDays(c) > 0).slice(0, 20).map(c => c.id)); optimizeRoute(); break; }
    case 'route-opt': optimizeRoute(); break;
    case 'route-clear': mapUI.stops = []; drawPins(); break;
    case 'stop-rm': mapUI.stops.splice(+d.i, 1); drawPins(); break;
    case 'stop-up': { const i = +d.i; if (i > 0) { const t = mapUI.stops[i]; mapUI.stops[i] = mapUI.stops[i - 1]; mapUI.stops[i - 1] = t; drawPins(); } break; }
    case 'route-log': { const o = d.o; mapUI.stops.forEach(s => logAct(s.type, s.id, s.type === 'contact' ? 'popby' : 'doorknock', s.type === 'contact' && o === 'noans' ? 'sent' : o, 'Route')); toast(`Logged ${mapUI.stops.length} stops`); renderNav(); break; }
    case 'new-plan': { const p = { id: uid(), name: 'New plan', audience: 'contact', repeat: false, steps: [] }; S.plans.push(p); save(); planSel = null; go('plans', p.id); break; }
    case 'del-plan': { const p = byId('plans', d.id); confirmBox(`Delete "${esc(p.name)}"? People on it will stop getting its steps.`, 'Delete plan', () => { S.plans = S.plans.filter(x => x.id !== d.id); S.enroll = S.enroll.filter(x => x.planId !== d.id); save(); go('plans'); }); break; }
    case 'add-step': { const p = byId('plans', d.id); const last = p.steps[p.steps.length - 1]; const s = { id: uid(), day: last ? last.day + 2 : 0, kind: d.kind, title: STEP_KINDS[d.kind], body: '' }; p.steps.push(s); planSel = s.id; save(); rerender(); break; }
    case 'sel-step': planSel = d.id; rerender(); break;
    case 'del-step': { const p = byId('plans', routeArg); p.steps = p.steps.filter(s => s.id !== d.id); planSel = null; save(); rerender(); break; }
    case 'plan-tier': { const p = byId('plans', d.id); const m = modal(`<h2>Start "${esc(p.name)}"</h2><p class="muted">For everyone in a tier who isn't already on a plan.</p><div class="inline" style="margin-top:10px">${TIERS.map(t => `<button class="btn" data-t="${t}">${t} (${activeSOI().filter(c => c.tier === t && !S.enroll.some(en => en.tid === c.id && en.status === 'active')).length})</button>`).join('')}</div><div class="mf"><button class="btn ghost" data-x>Cancel</button></div>`); m.querySelector('[data-x]').onclick = closeModal; $$('[data-t]', m).forEach(b => b.onclick = () => { const ids = activeSOI().filter(c => c.tier === b.dataset.t && !S.enroll.some(en => en.tid === c.id && en.status === 'active')).map(c => c.id); const n = enroll(p.id, 'contact', ids); closeModal(); toast(n + ' people started'); rerender(); }); break; }
    case 'plan-newexp': { const ids = S.expireds.filter(x => x.status === 'new').map(x => x.id); const n = enroll(d.id, 'expired', ids); toast(n + ' expireds started'); rerender(); break; }
    case 'export-contacts': exportContacts(S.contacts); break;
    case 'export-lofty': exportLofty(S.contacts.filter(c => TIERS.includes(c.tier) || c.pastClient || isPartner(c))); break;
    case 'call-script': { const c = byId('contacts', d.id); const m = modal(`<div class="eyebrow">${esc(c.tier)} tier · last call ${ago((lastTouches().get(c.id) || {}).call)}</div><h2>Call ${esc(fullName(c))}</h2><div class="script">${callScript(c)}</div><div class="mf"><button class="btn" data-o>Open record</button>${c.phone ? `<a class="btn pri" href="${telHref(c.phone)}" data-c>Call ${esc(c.phone)}</a>` : ''}</div>`); m.querySelector('[data-o]').onclick = () => { closeModal(); openContact(c.id); }; const cl = m.querySelector('[data-c]'); if (cl) cl.onclick = () => { closeModal(); setTimeout(() => openLogModal('contact', c.id, 'call'), 400); }; break; }
    case 'log-now': { logAct('contact', d.id, d.kind, d.out || 'sent', ''); toast('Logged: ' + ACT_KINDS[d.kind]); rerender(); break; }
    case 'scroll-to': { const el = document.getElementById(d.to); if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' }); break; }
    case 'copy-tags': { const c = byId('contacts', d.id); const t = loftyTags(c).join(', '); (navigator.clipboard ? navigator.clipboard.writeText(t) : Promise.reject()).then(() => toast('Copied: ' + t), () => modal(`<h2>Lofty tags</h2><div class="script">${esc(t)}</div><div class="mf"><button class="btn pri" onclick="document.getElementById('modal').remove()">Done</button></div>`)); break; }
    case 'handoff-done': { const c = byId('contacts', d.id); const rule = (typeof HANDOFF_RULES !== 'undefined' && HANDOFF_RULES[c.timeline]) || { dueDays: 2 }; c.handoff = 'sent'; c.handoffSent = today(); c.handoffDue = addDays(today(), rule.dueDays); c.loftyTaskId = ''; c.handoffTaskDone = false; S.acts.unshift({ id: uid(), at: today(), ts: Date.now(), type: 'contact', tid: c.id, kind: 'handoff', outcome: '', note: 'Set up in Lofty by hand' }); save(); toast(fullName(c) + ' is in Lofty. Porchside will watch for the follow-up.'); reopenDetail(); rerender(); break; }
    case 'make-first': { const c = byId('contacts', d.id); c.tier = '1st'; bumpRhythm(); save(); toast(fullName(c) + ' is now 1st tier'); rerender(); break; }
    case 'hand-raise': handRaiseForm(d.id); break;
    case 'flag-engaged': { const c = byId('contacts', d.id); c.engaged = c.engaged && daysBetween(c.engaged, today()) < 8 ? '' : today(); save(); toast(c.engaged ? 'Flagged: send them a personal video' : 'Cleared'); reopenDetail(); rerender(); break; }
    case 'route-popbys': { addStops('contact', dueBucket('popby').filter(c => c.lat).slice(0, 15).map(c => c.id)); go('map'); break; }
    case 'new-event': eventForm(); break;
    case 'open-event': openEvent(d.id); break;
    case 'export-expireds': exportExpireds(S.expireds); break;
    case 'backup': download('porchside-backup-' + today() + '.json', JSON.stringify(S), 'application/json'); break;
    case 'clear-sample': confirmBox('Remove all sample contacts, expireds, deals and activity? Your outreach plans stay.', 'Clear sample data', () => { wipeSample(); toast('Sample data cleared'); render(); }); break;
    case 'wipe': confirmBox('Erase every contact, expired, deal, plan and setting in this browser? Download a backup first if you might want it.', 'Erase everything', () => { localStorage.removeItem(KEY); S = null; load(); wipeSample(); render(); toast('Erased'); }); break;
  }
});
function exportContacts(list) { download('sphere-' + today() + '.csv', toCSV([['First Name', 'Last Name', 'Phone', 'Other Phones', 'Email', 'Address', 'Birthday', 'Connection Tier', 'Source', 'Segment', 'Tags', 'Facebook Profile', 'Instagram Profile', 'Last Touch', 'Notes'], ...list.map(c => [c.first, c.last, c.phone, allPhones(c).slice(1).join('; '), c.email, c.address, fmtBday(c.birthday), c.tier, c.source, c.segment, c.tags, c.fb, c.ig, c.lastTouch, c.notes])])); }
function exportExpireds(list) { download('expireds-' + today() + '.csv', toCSV([['Address', 'City', 'ZIP', 'MLS', 'Owner', 'Phone', 'Other Phones', 'Email', 'List Price', 'DOM', 'Expired', 'Status', 'Attempts', 'Last Touch', 'Notes'], ...list.map(e => [e.address, e.city, e.zip, e.mls, e.owner, e.phone, allPhones(e).slice(1).join('; '), e.email, e.price, e.dom, e.expDate, EXP_STATUS[e.status], e.attempts, e.lastTouch, e.notes])])); }

/* ---------- init ---------- */
/* (startup lives in 99-init.js so every module is loaded first) */
