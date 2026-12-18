/* ============================================================
   Pipeline, Map & routes, Outreach plans, Goals
   ============================================================ */

/* ---------- Pipeline ---------- */
let pipeType = 'listing';
views.pipeline = (main) => {
  const yr = String(new Date().getFullYear());
  const open = S.deals.filter(d => !isClosed(d) && d.stage !== 'Lost');
  const closedYTD = S.deals.filter(d => isClosed(d) && (d.closeDate || d.updated || '').startsWith(yr));
  const listingsActive = S.deals.filter(d => d.type === 'listing' && ['Signed', 'Active'].includes(d.stage)).length;
  const cols = [...STAGES[pipeType], 'Lost'];
  const deals = S.deals.filter(d => d.type === pipeType);
  main.innerHTML = `<div class="pad">
  <div class="head"><div><div class="eyebrow">Pipeline</div><h1>Deals in motion</h1><p class="lede">Drag a card to move it. Inspections live here too, so the income that carries you between closings is in the same place.</p></div>
  <div class="inline"><div class="seg">${Object.entries(DEAL_TYPES).map(([k, v]) => `<button class="${pipeType === k ? 'on' : ''}" data-act="pipe-type" data-t="${k}">${v}s</button>`).join('')}</div><button class="btn pri" data-act="add-deal">Add a deal</button></div></div>
  <div class="tiles" style="margin-bottom:16px"><div class="tile acc"><b>${listingsActive}</b><span>listings signed or active</span></div><div class="tile"><b>${fmtK(open.filter(d => d.type !== 'inspection').reduce((a, d) => a + dealGCI(d), 0))}</b><span>pending sales GCI</span></div><div class="tile good"><b>${fmtK(closedYTD.reduce((a, d) => a + dealGCI(d), 0))}</b><span>closed this year (incl. inspections)</span></div><div class="tile"><b>${closedYTD.filter(d => d.type === 'inspection').length}</b><span>inspections paid this year</span></div></div>
  <div class="board">${cols.map(st => { const list = deals.filter(d => d.stage === st); return `<section class="bcol" data-stage="${esc(st)}"><h3>${esc(st)} <small>${list.length}${list.length ? ' · ' + fmtK(list.reduce((a, d) => a + dealGCI(d), 0)) : ''}</small></h3>${list.map(d => `<article class="bcard" draggable="true" data-deal="${d.id}" data-act="edit-deal" data-id="${d.id}" tabindex="0"><b>${esc(d.name)}</b><small>${d.type === 'inspection' ? fmt$(dealGCI(d)) + ' fee' : (d.price ? fmtK(d.price) + ' · ' : '') + fmtK(dealGCI(d)) + ' GCI'}</small><div class="inline"><span class="tag${d.source === 'Expired' ? ' acc' : ''}">${esc(d.source || '—')}</span><small>${ago(d.updated || d.created)}</small></div></article>`).join('')}</section>`; }).join('')}</div>
  </div>`;
  let dragId = null;
  $$('.bcard').forEach(c => { c.ondragstart = e => { dragId = c.dataset.deal; e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', dragId); }; });
  $$('.bcol').forEach(col => {
    col.ondragover = e => { e.preventDefault(); col.classList.add('over'); };
    col.ondragleave = () => col.classList.remove('over');
    col.ondrop = e => { e.preventDefault(); col.classList.remove('over'); const d = byId('deals', dragId || e.dataTransfer.getData('text/plain')); if (!d) return; d.stage = col.dataset.stage; d.updated = today(); if (isClosed(d) && !d.closeDate) d.closeDate = today(); if (d.srcType === 'expired' && ['Signed', 'Active'].includes(d.stage)) { const x = byId('expireds', d.srcId); if (x) x.status = 'listed'; } save(); toast(d.name + ' → ' + d.stage); rerender(); };
  });
};
function dealForm(id) {
  const d = id ? byId('deals', id) : { type: pipeType, stage: STAGES[pipeType][0], name: '', price: '', commPct: 2.5, fee: S.settings.goal.inspFee, source: '', closeDate: '', notes: '' };
  const b = modal(`<h2>${id ? 'Edit deal' : 'New deal'}</h2><form id="df"><div class="grid2"><label class="f wide"><span>Name</span><input name="name" required value="${esc(d.name)}" placeholder="Client · address"></label>
  <label class="f"><span>Type</span><select name="type" id="dtype">${Object.entries(DEAL_TYPES).map(([k, v]) => `<option value="${k}"${d.type === k ? ' selected' : ''}>${v}</option>`).join('')}</select></label><label class="f"><span>Stage</span><select name="stage" id="dstage"></select></label>
  <label class="f"><span>Price</span><input name="price" inputmode="numeric" value="${esc(d.price)}"></label><label class="f"><span>Commission %</span><input name="commPct" inputmode="decimal" value="${esc(d.commPct)}"></label>
  <label class="f"><span>Inspection fee</span><input name="fee" inputmode="numeric" value="${esc(d.fee)}"></label><label class="f"><span>Source</span><input name="source" list="srcs" value="${esc(d.source)}"><datalist id="srcs"><option>SOI</option><option>Expired</option><option>Facebook</option><option>Instagram</option><option>Agent referral</option><option>Open house</option></datalist></label>
  <label class="f"><span>Close / paid date</span><input type="date" name="closeDate" value="${esc(d.closeDate)}"></label><label class="f wide"><span>Notes</span><textarea name="notes" rows="2">${esc(d.notes)}</textarea></label></div>
  <div class="mf">${id ? '<button type="button" class="btn ghost" data-del>Delete</button>' : ''}<button type="button" class="btn" data-x>Cancel</button><button class="btn pri">Save</button></div></form>`);
  const fillStages = () => { const t = $('#dtype').value; $('#dstage').innerHTML = [...STAGES[t], 'Lost'].map(s => `<option${s === d.stage ? ' selected' : ''}>${s}</option>`).join(''); };
  fillStages(); $('#dtype').onchange = fillStages;
  b.querySelector('[data-x]').onclick = closeModal;
  const del = b.querySelector('[data-del]'); if (del) del.onclick = () => { S.deals = S.deals.filter(x => x.id !== id); save(); closeModal(); toast('Deal deleted'); rerender(); };
  $('#df').onsubmit = e => { e.preventDefault(); const f = Object.fromEntries(new FormData(e.target)); const x = id ? d : { id: uid(), created: today() }; Object.assign(x, { name: f.name.trim(), type: f.type, stage: f.stage, price: +String(f.price).replace(/[^\d.]/g, '') || 0, commPct: +f.commPct || 0, fee: +String(f.fee).replace(/[^\d.]/g, '') || 0, source: f.source.trim(), closeDate: f.closeDate || (isClosed({ stage: f.stage }) ? today() : ''), notes: f.notes, updated: today() }); if (!id) S.deals.push(x); pipeType = x.type; save(); closeModal(); toast('Saved'); rerender(); };
}

/* ---------- Map & door-knock routes ---------- */
const mapUI = { exp: true, soi: true, tier: 'all', stops: [], geocoding: false };
const EXP_COLOR = { new: '#C4552F', working: '#D9A441', talked: '#4F6D7A', appt: '#1F3A33', listed: '#3F7A57', relisted: '#A79E90', dead: '#A79E90' };
const TIER_COLOR = { '1st': '#C4552F', '2nd': '#D9A441', '3rd+': '#6F8F76' };
function addStops(type, ids) { for (const id of ids) if (!mapUI.stops.some(s => s.id === id)) mapUI.stops.push({ type, id }); }
views.map = (main) => {
  const noGeo = [...S.expireds.filter(e => !e.lat && e.address), ...S.contacts.filter(c => !c.lat && c.address && TIERS.includes(c.tier))].length;
  main.innerHTML = `<div class="mapview"><div class="mtools"><b>Map & routes</b>
  <label class="check small"><input type="checkbox" id="mexp"${mapUI.exp ? ' checked' : ''}> Open expireds</label>
  <label class="check small"><input type="checkbox" id="msoi"${mapUI.soi ? ' checked' : ''}> Sphere</label>
  <select id="mtier"><option value="all">All tiers</option>${TIERS.map(t => `<option${mapUI.tier === t ? ' selected' : ''}>${t}</option>`).join('')}</select>
  <span class="grow"></span>${noGeo ? `<button class="btn sm" data-act="geocode">Place ${noGeo} addresses on the map</button>` : ''}<span class="small muted">Click a pin to add it to your route.</span></div>
  <div id="map"></div><aside class="mside" id="mside"></aside></div>`;
  $('#mexp').onchange = e => { mapUI.exp = e.target.checked; drawPins(); };
  $('#msoi').onchange = e => { mapUI.soi = e.target.checked; drawPins(); };
  $('#mtier').onchange = e => { mapUI.tier = e.target.value; drawPins(); };
  if (!window.L) { $('#map').innerHTML = '<p class="empty">The map needs an internet connection to load.</p>'; drawSide(); return; }
  const home = S.settings.home;
  const map = L.map('map', { zoomControl: true }).setView([home.lat, home.lng], 11);
  L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, attribution: '&copy; OpenStreetMap contributors' }).addTo(map);
  window.__map = map; window.__pins = L.layerGroup().addTo(map); window.__route = L.layerGroup().addTo(map);
  window.__mapCleanup = () => { map.remove(); window.__map = null; };
  setTimeout(() => map.invalidateSize(), 50);
  drawPins(true); drawSide();
};
function drawPins(fit) {
  if (!window.__map) { drawSide(); return; }
  const g = window.__pins; g.clearLayers(); const pts = [];
  const stopIds = new Set(mapUI.stops.map(s => s.id));
  if (mapUI.exp) S.expireds.filter(e => e.lat && ['new', 'working', 'talked', 'appt'].includes(e.status)).forEach(e => {
    const m = L.marker([e.lat, e.lng], { icon: L.divIcon({ className: '', html: `<div class="mk exp${stopIds.has(e.id) ? ' sel' : ''}" style="background:${EXP_COLOR[e.status]}"></div>`, iconSize: [16, 16], iconAnchor: [8, 8] }), title: e.address });
    m.bindTooltip(`<b>${esc(e.address)}</b><br>${esc(EXP_STATUS[e.status])} · score ${expScore(e)}`); m.on('click', () => toggleStop('expired', e.id)); g.addLayer(m); pts.push([e.lat, e.lng]);
  });
  if (mapUI.soi) activeSOI().filter(c => c.lat && (mapUI.tier === 'all' || c.tier === mapUI.tier)).forEach(c => {
    const m = L.marker([c.lat, c.lng], { icon: L.divIcon({ className: '', html: `<div class="mk${stopIds.has(c.id) ? ' sel' : ''}" style="background:${TIER_COLOR[c.tier]}"></div>`, iconSize: [16, 16], iconAnchor: [8, 8] }), title: fullName(c) });
    m.bindTooltip(`<b>${esc(fullName(c))}</b><br>${c.tier} tier · last touch ${ago(c.lastTouch)}`); m.on('click', () => toggleStop('contact', c.id)); g.addLayer(m); pts.push([c.lat, c.lng]);
  });
  const r = window.__route; r.clearLayers();
  const sp = mapUI.stops.map(s => target(s.type, s.id)).filter(t => t && t.lat);
  if (sp.length) { const h = S.settings.home; const line = [[h.lat, h.lng], ...sp.map(t => [t.lat, t.lng])]; r.addLayer(L.polyline(line, { color: '#1F3A33', weight: 3, dashArray: '2 8', lineCap: 'round' })); sp.forEach((t, i) => r.addLayer(L.marker([t.lat, t.lng], { icon: L.divIcon({ className: '', html: `<div class="mk-num">${i + 1}</div>`, iconSize: [22, 22], iconAnchor: [11, 11] }), interactive: false, zIndexOffset: 1000 }))); r.addLayer(L.marker([h.lat, h.lng], { icon: L.divIcon({ className: '', html: '<div class="mk-num" style="background:#D9A441;color:#1F3A33">⌂</div>', iconSize: [22, 22], iconAnchor: [11, 11] }), title: h.label })); }
  if (fit && pts.length) window.__map.fitBounds(pts, { padding: [30, 30], maxZoom: 14 });
  drawSide();
}
function toggleStop(type, id) { const i = mapUI.stops.findIndex(s => s.id === id); if (i >= 0) mapUI.stops.splice(i, 1); else mapUI.stops.push({ type, id }); drawPins(); }
function optimizeRoute() {
  const h = S.settings.home; let cur = { lat: h.lat, lng: h.lng }; const left = mapUI.stops.filter(s => { const t = target(s.type, s.id); return t && t.lat; }); const out = [];
  const dist = (a, b) => (a.lat - b.lat) ** 2 + ((a.lng - b.lng) * Math.cos(a.lat * Math.PI / 180)) ** 2;
  while (left.length) { let bi = 0, bd = Infinity; left.forEach((s, i) => { const d = dist(cur, target(s.type, s.id)); if (d < bd) { bd = d; bi = i; } }); const s = left.splice(bi, 1)[0]; out.push(s); cur = target(s.type, s.id); }
  mapUI.stops = [...out, ...mapUI.stops.filter(s => !out.includes(s))]; drawPins();
}
function routeLinks() {
  const h = S.settings.home; const addr = t => t.lat ? t.lat + ',' + t.lng : encodeURIComponent(t.address + (t.city ? ', ' + t.city : ''));
  const stops = mapUI.stops.map(s => target(s.type, s.id)).filter(Boolean); const links = [];
  for (let i = 0; i < stops.length; i += 9) { const chunk = stops.slice(i, i + 9); const origin = i === 0 ? h.lat + ',' + h.lng : addr(stops[i - 1]); const dest = addr(chunk[chunk.length - 1]); const wp = chunk.slice(0, -1).map(addr).join('|'); links.push(`https://www.google.com/maps/dir/?api=1&origin=${origin}&destination=${dest}${wp ? '&waypoints=' + wp : ''}&travelmode=driving`); }
  return links;
}
function drawSide() {
  const el = $('#mside'); if (!el) return; const stops = mapUI.stops.map(s => ({ s, t: target(s.type, s.id) })).filter(x => x.t);
  const links = routeLinks();
  el.innerHTML = `<h3 style="margin-top:0">Route · ${stops.length} stop${stops.length === 1 ? '' : 's'}</h3>
  <p class="small muted">Starts at ${esc(S.settings.home.label)}. Click pins to add stops, or pick quick routes below.</p>
  <div class="inline" style="margin:8px 0"><button class="btn sm" data-act="route-quick" data-q="newexp">New expireds</button><button class="btn sm" data-act="route-quick" data-q="t1">1st-tier pop-bys</button><button class="btn sm" data-act="route-quick" data-q="due">Overdue sphere</button></div>
  ${stops.length ? `<ol class="stops">${stops.map(({ s, t }, i) => `<li><span class="num-b">${i + 1}</span><div class="grow" style="flex:1;min-width:0"><b>${esc(s.type === 'contact' ? fullName(t) : t.address)}</b><small>${esc(s.type === 'contact' ? (t.address || 'no address') : (t.owner || '') + (t.status ? ' · ' + EXP_STATUS[t.status] : ''))}${t.lat ? '' : ' · <span class="warn-t">not on map yet</span>'}</small></div><button class="ib btn sm ghost" data-act="stop-up" data-i="${i}" aria-label="Move up"${i ? '' : ' disabled'}>↑</button><button class="btn sm ghost" data-act="stop-rm" data-i="${i}" aria-label="Remove">✕</button></li>`).join('')}</ol>
  <div class="inline" style="margin-top:10px"><button class="btn sm" data-act="route-opt">Shortest order</button>${links.map((l, i) => `<a class="btn sm pri" href="${l}" target="_blank" rel="noopener">Open in Google Maps${links.length > 1 ? ' (' + (i + 1) + ')' : ''}</a>`).join('')}</div>
  <div class="inline" style="margin-top:8px"><button class="btn sm" data-act="route-log" data-o="conv">Log all: talked</button><button class="btn sm" data-act="route-log" data-o="noans">Log all: no one home</button><button class="btn sm ghost" data-act="route-clear">Clear</button></div>` : '<p class="empty">No stops yet.</p>'}
  <h3>Legend</h3><div class="small" style="display:grid;gap:4px">${Object.entries({ New: 'new', Working: 'working', Talked: 'talked', 'Appt set': 'appt' }).map(([l, k]) => `<span class="inline"><i class="dot" style="background:${EXP_COLOR[k]};border-radius:2px"></i>Expired · ${l}</span>`).join('')}${TIERS.map(t => `<span class="inline"><i class="dot" style="background:${TIER_COLOR[t]}"></i>Sphere · ${t}</span>`).join('')}</div>`;
}
async function geocodeMissing() {
  if (mapUI.geocoding) return; const list = [...S.expireds.filter(e => !e.lat && e.address).map(x => ['expired', x]), ...S.contacts.filter(c => !c.lat && c.address && TIERS.includes(c.tier)).map(x => ['contact', x])];
  if (!list.length) return; mapUI.geocoding = true; let ok = 0, i = 0;
  toast(`Looking up ${list.length} addresses (about ${Math.ceil(list.length * 1.1 / 60)} min). Keep this tab open.`);
  for (const [type, x] of list) {
    i++; const q = type === 'expired' ? [x.address, x.city, 'MI', x.zip].filter(Boolean).join(', ') : x.address;
    try { const r = await fetch('https://nominatim.openstreetmap.org/search?format=json&limit=1&countrycodes=us&q=' + encodeURIComponent(q), { headers: { 'Accept-Language': 'en' } }); const j = await r.json(); if (j[0]) { x.lat = +j[0].lat; x.lng = +j[0].lon; ok++; } } catch (e) {}
    if (i % 10 === 0) { save(); drawPins(); toast(`Placed ${ok} of ${i} so far…`); }
    await new Promise(r => setTimeout(r, 1100));
  }
  mapUI.geocoding = false; save(); toast(`Placed ${ok} of ${list.length} addresses on the map`); if (route === 'map') rerender();
}

/* ---------- Outreach plans ---------- */
let planSel = null;
views.plans = (main, arg) => {
  if (arg === 'insider') return insiderLibrary(main);
  if (arg) { const p = byId('plans', arg); if (p) return planBuilder(main, p); }
  main.innerHTML = `<div class="pad"><div class="head"><div><div class="eyebrow">Touch plans</div><h1>A rhythm for every relationship</h1><p class="lede">Your tier rhythm (calls, notes, pop-bys, social, coffee) runs on its own from Goals. Plans here are extra sequences you start on someone: a welcome for a new contact, the 14-day expired blitz, or anything you build.</p></div><button class="btn pri" data-act="new-plan">New touch plan</button></div>
  <a class="card insider-link" href="#/plans/insider"><div><b>SOI Insider Year</b><span>Runs in Lofty. This month: ${esc(insiderNow().theme)}. See all 12 months of emails, postcards, texts and call points.</span></div><span class="btn sm">Open</span></a>
  <div class="planlist">${S.plans.map(p => { const n = S.enroll.filter(e => e.planId === p.id && e.status === 'active').length; return `<article class="plancard"><div class="inline"><b class="grow" style="flex:1">${esc(p.name)}</b><span class="tag${p.audience === 'expired' ? ' acc' : ''}">${p.audience === 'expired' ? 'Expireds' : p.audience === 'any' ? 'Anyone' : 'Sphere'}</span></div><span class="small muted">${p.steps.length} steps over ${p.steps.length ? Math.max(...p.steps.map(s => s.day)) : 0} days${p.repeat ? ' · repeats' : ''} · ${n} active</span><ol>${p.steps.slice(0, 5).map(s => `<li>Day ${s.day}: ${esc(s.title)}</li>`).join('')}${p.steps.length > 5 ? `<li>…and ${p.steps.length - 5} more</li>` : ''}</ol><div class="inline" style="margin-top:auto"><a class="btn sm" href="#/plans/${p.id}">Edit</a>${p.audience !== 'expired' ? `<button class="btn sm" data-act="plan-tier" data-id="${p.id}">Start for a tier…</button>` : `<button class="btn sm" data-act="plan-newexp" data-id="${p.id}">Start for all new expireds</button>`}</div></article>`; }).join('')}</div></div>`;
};
function planBuilder(main, p) {
  p.steps.sort((a, b) => a.day - b.day); const sel = p.steps.find(s => s.id === planSel) || null;
  const sample = p.audience === 'expired' ? S.expireds[0] : activeSOI()[0];
  const n = S.enroll.filter(e => e.planId === p.id && e.status === 'active').length;
  main.innerHTML = `<div class="pad"><a class="small muted" href="#/plans">← All plans</a>
  <div class="head" style="margin-top:6px"><div class="grow" style="flex:1"><input id="pname" value="${esc(p.name)}" style="font:800 1.4rem var(--disp);width:100%;border-color:transparent;padding:4px 0" aria-label="Plan name"></div>
  <div class="inline"><select id="paud"><option value="contact"${p.audience === 'contact' ? ' selected' : ''}>For sphere contacts</option><option value="expired"${p.audience === 'expired' ? ' selected' : ''}>For expireds</option><option value="any"${p.audience === 'any' ? ' selected' : ''}>For anyone</option></select><label class="check small"><input type="checkbox" id="prep"${p.repeat ? ' checked' : ''}> Repeats when done</label><span class="small muted">${n} active</span><button class="btn sm ghost" data-act="del-plan" data-id="${p.id}">Delete plan</button></div></div>
  <div class="builder">
   <div class="palette"><span class="small muted" style="font-weight:700">Drag or click to add</span>${Object.entries(STEP_KINDS).map(([k, v]) => `<button class="pal" draggable="true" data-kind="${k}" data-act="add-step" data-id="${p.id}">${sico(k)}${v}</button>`).join('')}</div>
   <div><ol class="steps" id="steps">${p.steps.length ? p.steps.map(s => `<li class="step${sel && sel.id === s.id ? ' sel' : ''}" draggable="true" data-step="${s.id}" data-act="sel-step" data-id="${s.id}"><span class="day">Day ${s.day}</span>${sico(s.kind)}<b>${esc(s.title)}</b><span class="small muted">${STEP_KINDS[s.kind]}</span></li>`).join('') : ''}</ol>${p.steps.length ? '' : '<div class="steps-empty" id="stepsempty">Drag a touch here to start the plan.</div>'}<p class="small muted">Drag steps to reorder. A step moved later takes the day of the step before it, so you can adjust the day on the right.</p></div>
   <div class="inspector card">${sel ? `<h3 style="margin-top:0">Edit step</h3><div class="grid2"><label class="f"><span>Day</span><input type="number" min="0" id="sday" value="${sel.day}"></label><label class="f"><span>Touch</span><select id="skind">${Object.entries(STEP_KINDS).map(([k, v]) => `<option value="${k}"${sel.kind === k ? ' selected' : ''}>${v}</option>`).join('')}</select></label></div><label class="f"><span>Title</span><input id="stitle" value="${esc(sel.title)}"></label><label class="f"><span>Script or message</span><textarea id="sbody" rows="7">${esc(sel.body)}</textarea></label><p class="small muted">Merge fields: {first} {address} {price} {dom} {agent} {brokerage}</p>${sample ? `<div class="small" style="margin-top:6px"><b>Preview</b> for ${esc(p.audience === 'expired' ? sample.address : fullName(sample))}</div><div class="prev" id="sprev">${esc(mergeText(sel.body, p.audience === 'expired' ? 'expired' : 'contact', sample.id))}</div>` : ''}<div class="mf"><button class="btn sm ghost" data-act="del-step" data-id="${sel.id}">Remove step</button></div>` : `<h3 style="margin-top:0">How plans work</h3><p class="small">Day 0 is the day you start the plan for someone. Each step lands on Today when its day arrives, with the script ready. Click a step to edit it.</p>`}</div>
  </div></div>`;
  $('#pname').onchange = e => { p.name = e.target.value.trim() || 'Untitled plan'; save(); toast('Saved'); };
  $('#paud').onchange = e => { p.audience = e.target.value; save(); };
  $('#prep').onchange = e => { p.repeat = e.target.checked; save(); };
  if (sel) {
    const up = () => { sel.day = Math.max(0, +$('#sday').value || 0); sel.kind = $('#skind').value; sel.title = $('#stitle').value; sel.body = $('#sbody').value; save(); const pv = $('#sprev'); if (pv && sample) pv.textContent = mergeText(sel.body, p.audience === 'expired' ? 'expired' : 'contact', sample.id); };
    ['#sday', '#skind', '#stitle', '#sbody'].forEach(s => $(s).addEventListener('input', up));
    ['#sday', '#skind'].forEach(s => $(s).addEventListener('change', () => { up(); rerender(); }));
  }
  // drag & drop: palette -> list, and reorder
  const list = $('#steps'), emptyBox = $('#stepsempty'); let dragStep = null, line = null;
  const clearLine = () => { if (line) { line.remove(); line = null; } };
  const posIndex = y => { const items = $$('.step', list); for (let i = 0; i < items.length; i++) { const r = items[i].getBoundingClientRect(); if (y < r.top + r.height / 2) return i; } return items.length; };
  const showLine = y => { clearLine(); line = document.createElement('div'); line.className = 'dropline'; const items = $$('.step', list); const i = posIndex(y); if (i < items.length) list.insertBefore(line, items[i]); else list.appendChild(line); };
  $$('.pal').forEach(b => b.ondragstart = e => { e.dataTransfer.setData('text/kind', b.dataset.kind); dragStep = null; });
  $$('.step', list).forEach(s => { s.ondragstart = e => { dragStep = s.dataset.step; s.classList.add('dragging'); e.dataTransfer.setData('text/step', dragStep); }; s.ondragend = () => { s.classList.remove('dragging'); clearLine(); }; });
  const over = e => { e.preventDefault(); if (list.children.length) showLine(e.clientY); };
  const drop = e => {
    e.preventDefault(); const i = list.children.length ? posIndex(e.clientY) : 0; clearLine(); const kind = e.dataTransfer.getData('text/kind');
    const prevDay = i > 0 ? p.steps[Math.min(i, p.steps.length) - 1].day : 0;
    if (kind) { const s = { id: uid(), day: prevDay + (p.steps.length ? (i > 0 ? 2 : 0) : 0), kind, title: STEP_KINDS[kind], body: '' }; p.steps.splice(i, 0, s); planSel = s.id; }
    else if (dragStep) { const from = p.steps.findIndex(s => s.id === dragStep); const s = p.steps.splice(from, 1)[0]; const to = from < i ? i - 1 : i; p.steps.splice(to, 0, s); const before = p.steps[to - 1], after = p.steps[to + 1]; if (before && s.day < before.day) s.day = before.day; if (after && s.day > after.day) s.day = before ? before.day : 0; planSel = s.id; }
    save(); rerender();
  };
  [list, emptyBox].filter(Boolean).forEach(z => { z.ondragover = over; z.ondrop = drop; z.ondragleave = e => { if (!z.contains(e.relatedTarget)) clearLine(); }; });
}

/* ---------- Goals & accountability ---------- */
function dailyTargets() {
  const s = S.settings; const f = expFunnel(); const workdays = 250; const SOI = activeSOI();
  const manual = TIERS.reduce((a, t) => a + SOI.filter(c => c.tier === t).length * plannedManual(t), 0);
  const calls = TIERS.reduce((a, t) => a + SOI.filter(c => c.tier === t).length * (s.rhythm[t] && s.rhythm[t].call ? 365 / s.rhythm[t].call : 0), 0);
  const expTouches = s.exp.perMonth * 12 * 8;
  return { convs: Math.max(1, Math.ceil((f.convs + calls * .6) / workdays)), touches: Math.max(1, Math.ceil((manual + expTouches) / workdays)), manual };
}
function weekly(fn, weeksBack) { const end = addDays(today(), -weeksBack * 7), start = addDays(end, -6); return S.acts.filter(a => a.at >= start && a.at <= end && fn(a)).length; }
views.goals = (main) => {
  const s = S.settings; const yr = String(new Date().getFullYear()); const SOI = activeSOI();
  const soiN = SOI.length; const soiG = soiGCI(soiN); const f = expFunnel(); const insG = s.goal.inspFee * s.goal.inspPerMonth * 12;
  const proj = soiG + f.gci + insG; const gap = s.goal.gci - proj; const tgt = dailyTargets();
  const closed = S.deals.filter(d => isClosed(d) && (d.closeDate || d.updated || '').startsWith(yr));
  const closedBy = src => closed.filter(src).reduce((a, d) => a + dealGCI(d), 0);
  const cSOI = closedBy(d => d.type !== 'inspection' && d.source !== 'Expired'), cExp = closedBy(d => d.type !== 'inspection' && d.source === 'Expired'), cIns = closedBy(d => d.type === 'inspection');
  const weeks = []; for (let w = 7; w >= 0; w--) { const end = addDays(today(), -w * 7), start = addDays(end, -6); const a = S.acts.filter(x => x.at >= start && x.at <= end && !NOT_TOUCH.has(x.kind)); weeks.push({ label: niceDate(start), touches: a.length, convs: a.filter(x => ['conv', 'appt', 'attended'].includes(x.outcome)).length, appts: a.filter(x => x.outcome === 'appt').length }); }
  const mx = Math.max(1, ...weeks.map(w => w.touches)); const last7 = weeks[7];
  // relationship scorecard (the playbook's weekly scorecard, the part Porchside owns)
  const wkTarget = b => Math.round(TIERS.reduce((a, t) => a + SOI.filter(c => c.tier === t).length * (s.rhythm[t] && s.rhythm[t][b] ? 7 / s.rhythm[t][b] : 0), 0));
  const isC = a => a.type === 'contact';
  const SC = [
    ['Hand-raises', a => isC(a) && a.kind === 'handraise', null, 'The only leading indicator that matters'],
    ['Handed to Lofty', null, null, 'Hand-raises marked done in Lofty'],
    ['Conversations', a => isC(a) && ['conv', 'appt', 'attended'].includes(a.outcome), null, 'Automation opens the door; you have the conversation'],
    ['Referrals received', a => isC(a) && a.kind === 'referral', null, 'Sphere health'],
    ['Reviews received', a => isC(a) && a.kind === 'review', null, ''],
    ...Object.entries(BUCKETS).map(([b, v]) => [v.label, a => isC(a) && KIND_BUCKET[a.kind] === b && !(v.skip || []).includes(a.outcome), wkTarget(b), ''])
  ];
  const handedIn = w => { const end = addDays(today(), -w * 7), start = addDays(end, -6); return S.contacts.filter(c => c.handoff === 'done' && c.handoffDone >= start && c.handoffDone <= end).length; };
  const tierRows = TIERS.map(t => { const list = SOI.filter(c => c.tier === t); const mine = list.length ? list.reduce((a, c) => a + touchesThisYear(c).mine, 0) / list.length : 0; return { t, n: list.length, mine: Math.round(mine), plan: Math.round(plannedManual(t)), lofty: s.loftyBaseline }; });
  const num = (path, v, step, label) => `<label class="f"><span>${label}</span><input type="number" step="${step}" data-set="${path}" value="${v}"></label>`;
  main.innerHTML = `<div class="pad">
  <div class="head"><div><div class="eyebrow">Goals & accountability</div><h1>${fmtK(s.goal.gci)} this year</h1><p class="lede">Two legs carry the business: a sphere big enough to feed you, and listings won from expireds. Inspections cover the gaps between closings.</p></div></div>
  <div class="tiles"><div class="tile ${gap > 0 ? 'warn' : 'good'}"><b>${fmtK(proj)}</b><span>projected GCI at today's numbers</span></div><div class="tile ${gap > 0 ? 'crit' : 'good'}"><b>${gap > 0 ? fmtK(gap) : 'On track'}</b><span>${gap > 0 ? 'gap to goal' : 'projection meets your goal'}</span></div><div class="tile good"><b>${fmtK(cSOI + cExp + cIns)}</b><span>closed so far this year</span></div><div class="tile acc"><b>${tgt.convs}</b><span>conversations a day to stay on pace</span></div><div class="tile"><b>${tgt.touches}</b><span>relationship touches a day</span></div></div>
  <h2>Weekly relationship scorecard</h2><p class="lede" style="margin:-4px 0 10px">The part of your playbook's scorecard that lives here. Lofty reports opens, unsubscribes and path counts.</p>
  <div class="tablewrap"><table class="tbl scoregrid"><thead><tr><th>Metric</th>${[3, 2, 1, 0].map(w => `<th class="n">${w === 0 ? 'This week' : niceDate(addDays(today(), -w * 7 - 6))}</th>`).join('')}<th class="n">Weekly plan</th><th>Why it matters</th></tr></thead><tbody>
  ${SC.map(([label, fn, target, why]) => `<tr><td><b>${label}</b></td>${[3, 2, 1, 0].map(w => { const v = fn ? weekly(fn, w) : handedIn(w); return `<td class="n${target != null && w === 0 ? (v >= target ? ' good-t' : ' warn-t') : ''}">${v}</td>`; }).join('')}<td class="n muted">${target != null ? target : ''}</td><td class="wrap small muted">${why}</td></tr>`).join('')}
  </tbody></table></div>
  <h2>Touches a year, by tier</h2>
  <div class="tablewrap"><table class="tbl"><thead><tr><th>Tier</th><th class="n">People</th><th class="n">Your plan</th><th class="n">You, last 12 months</th><th class="n">Lofty automated</th><th class="n">Total</th><th style="width:28%">Toward ${s.touchGoal}</th></tr></thead><tbody>
  ${tierRows.map(r => { const tot = r.mine + r.lofty; return `<tr><td><span class="tier ${tierCls(r.t)}">${r.t}</span></td><td class="n">${r.n}</td><td class="n">${r.plan}</td><td class="n">${r.mine}</td><td class="n">${r.lofty}</td><td class="n"><b>${tot}</b></td><td><div class="bar${tot >= s.touchGoal ? ' good' : ''}"><i style="width:${clamp(tot / s.touchGoal * 100, 0, 100)}%"></i></div></td></tr>`; }).join('')}
  </tbody></table></div>
  <p class="small muted" style="margin-top:6px">Your playbook's targets: about 266 a year for A, 217 for B, 194 for C, and anyone in a Lofty sales path clears 250. Count your Lofty automated touches below if they change.</p>
  <h2>Where the money comes from</h2>
  <div class="tablewrap"><table class="tbl"><thead><tr><th>Leg</th><th>Driver</th><th class="n">Projected</th><th class="n">Closed YTD</th><th style="width:30%">Share of goal</th></tr></thead><tbody>
  <tr><td><b>Sphere</b></td><td class="wrap">${soiN} people × ${s.soi.yieldPct}% a year × ${fmtK(s.soi.price)} × ${s.soi.commPct}%${soiN < s.soi.target ? ` · <span class="warn-t">${s.soi.target - soiN} short of ${s.soi.target}</span>` : ''}</td><td class="n">${fmtK(soiG)}</td><td class="n">${fmtK(cSOI)}</td><td><div class="bar t2"><i style="width:${clamp(soiG / s.goal.gci * 100, 0, 100)}%"></i></div></td></tr>
  <tr><td><b>Expired listings</b></td><td class="wrap">${s.exp.perMonth} expireds a month → ${Math.round(f.appts)} appointments → ${Math.round(f.listings)} listings → ${Math.round(f.sold)} sold</td><td class="n">${fmtK(f.gci)}</td><td class="n">${fmtK(cExp)}</td><td><div class="bar"><i style="width:${clamp(f.gci / s.goal.gci * 100, 0, 100)}%"></i></div></td></tr>
  <tr><td><b>Home inspections</b></td><td class="wrap">${s.goal.inspPerMonth} a month × ${fmt$(s.goal.inspFee)}</td><td class="n">${fmtK(insG)}</td><td class="n">${fmtK(cIns)}</td><td><div class="bar good"><i style="width:${clamp(insG / s.goal.gci * 100, 0, 100)}%"></i></div></td></tr>
  </tbody></table></div>
  ${gap > 0 ? `<div class="callout warn" style="margin-top:10px"><b>To close the ${fmtK(gap)} gap</b>, any one of these gets you there: grow your sphere by <b>${soiPeopleFor(gap)} people</b>, or work <b>${Math.ceil(gap / (f.gci / s.exp.perMonth || 1))} more expireds a month</b>, or do <b>${Math.ceil(gap / (s.goal.inspFee * 12))} more inspections a month</b>.</div>` : ''}
  <h2>Last 8 weeks</h2>
  <div class="card"><svg class="chart" viewBox="0 0 640 170" role="img" aria-label="Weekly touches and conversations" style="width:100%;height:auto;display:block">${weeks.map((w, i) => { const x = 20 + i * 77, h1 = w.touches / mx * 120, h2 = w.convs / mx * 120; return `<rect x="${x}" y="${140 - h1}" width="30" height="${h1}" rx="3" fill="var(--sage)"><title>${w.touches} touches</title></rect><rect x="${x + 33}" y="${140 - h2}" width="30" height="${h2}" rx="3" fill="var(--terra)"><title>${w.convs} conversations</title></rect><text x="${x + 31}" y="158" text-anchor="middle" font-size="10" fill="var(--muted)">${esc(w.label)}</text><text x="${x + 15}" y="${136 - h1}" text-anchor="middle" font-size="10" fill="var(--ink)">${w.touches}</text>`; }).join('')}<line x1="10" x2="630" y1="140" y2="140" stroke="var(--rule)"/></svg>
  <div class="inline small"><span class="inline"><i class="dot" style="background:var(--sage)"></i>Touches</span><span class="inline"><i class="dot" style="background:var(--terra)"></i>Conversations</span><span class="muted">This week: ${last7.touches} touches (plan ${tgt.touches * 5}), ${last7.convs} conversations (plan ${tgt.convs * 5}).</span></div></div>
  <h2>Assumptions</h2><p class="lede" style="margin-bottom:10px">Change any number and everything above updates.</p>
  <div class="card"><h3 style="margin-top:0">Relationship rhythm: days between touches</h3><p class="small muted" style="margin-bottom:8px">Leave a box empty to skip that touch for a tier. Defaults come from your Sphere 250+ playbook.</p>
  <div class="tablewrap" style="box-shadow:none"><table class="tbl"><thead><tr><th>Tier</th>${Object.values(BUCKETS).map(b => `<th>${b.label}</th>`).join('')}</tr></thead><tbody>${TIERS.map(t => `<tr><td><span class="tier ${tierCls(t)}">${t}</span></td>${Object.keys(BUCKETS).map(b => `<td><input type="number" min="1" style="width:84px" data-rh="${t}|${b}" value="${(s.rhythm[t] || {})[b] || ''}" aria-label="${t} ${BUCKETS[b].label} days"></td>`).join('')}</tr>`).join('')}</tbody></table></div>
  <div class="grid3" style="margin-top:10px">${num('loftyBaseline', s.loftyBaseline, 1, 'Lofty automated touches a year')}${num('touchGoal', s.touchGoal, 1, 'Touches a year goal')}</div></div>
  <div class="cols3" style="margin-top:14px">
   <div class="card calc"><h3 style="margin-top:0">Goal & inspections</h3>${num('goal.gci', s.goal.gci, 1000, 'Annual GCI goal ($)')}${num('goal.inspFee', s.goal.inspFee, 5, 'Average inspection fee ($)')}${num('goal.inspPerMonth', s.goal.inspPerMonth, 1, 'Inspections a month')}</div>
   <div class="card calc"><h3 style="margin-top:0">Sphere</h3>${num('soi.target', s.soi.target, 1, 'Sphere size target')}${num('soi.yieldPct', s.soi.yieldPct, .1, '% of sphere that transacts or refers each year')}${num('soi.price', s.soi.price, 5000, 'Average sale price ($)')}${num('soi.commPct', s.soi.commPct, .1, 'Commission per side (%)')}</div>
   <div class="card calc"><h3 style="margin-top:0">Expireds</h3>${num('exp.perMonth', s.exp.perMonth, 1, 'Expireds worked a month')}${num('exp.contactPct', s.exp.contactPct, 1, '% you reach')}${num('exp.apptPct', s.exp.apptPct, 1, '% of conversations → appointment')}${num('exp.listPct', s.exp.listPct, 1, '% of appointments → listing')}${num('exp.soldPct', s.exp.soldPct, 1, '% of listings that sell')}${num('exp.price', s.exp.price, 5000, 'Average list price ($)')}${num('exp.commPct', s.exp.commPct, .1, 'Listing commission (%)')}</div>
  </div></div>`;
  $$('[data-set]').forEach(inp => inp.onchange = () => { const path = inp.dataset.set.split('.'); let o = S.settings; while (path.length > 1) { const k = path.shift(); o = o[k]; } o[path[0]] = +inp.value || 0; save(); rerender(); });
  $$('[data-rh]').forEach(inp => inp.onchange = () => { const [t, b] = inp.dataset.rh.split('|'); const r = S.settings.rhythm[t] = S.settings.rhythm[t] || {}; const v = Math.round(+inp.value); if (v > 0) r[b] = v; else delete r[b]; bumpRhythm(); save(); rerender(); });
};
/* ---------- the 12-month Insider library (what Lofty sends) ---------- */
let insiderSel = new Date().getMonth();
function insiderLibrary(main) {
  const M = INSIDER[insiderSel];
  main.innerHTML = `<div class="pad"><a class="small muted" href="#/plans">← All touch plans</a>
  <div class="head" style="margin-top:6px"><div><div class="eyebrow">Runs in Lofty</div><h1>SOI Insider Year</h1><p class="lede">One plan a month, auto-applied to everyone tagged SOI: four emails (owners, buyers, investors, community), a postcard, a text, and a call task for Tier-A. Use it to know what your sphere just heard from you.</p></div></div>
  <div class="chips" style="margin-bottom:16px">${INSIDER.map((x, i) => `<button class="chip${i === insiderSel ? ' on' : ''}" data-act="insider-month" data-i="${i}">${x.m}</button>`).join('')}</div>
  <div class="split"><div><section class="card"><h2 style="margin-top:0">${esc(new Date(2000, insiderSel, 1).toLocaleDateString(undefined, { month: 'long' }))}: ${esc(M.theme)}</h2>
  <ol class="weeks">${M.w.map((s, i) => `<li><span>Day ${INSIDER_DAYS[i] + 1}</span><div><b>${esc(s)}</b><small>Week ${i + 1} · ${INSIDER_WEEKS[i]}</small></div></li>`).join('')}</ol></section>
  <section class="card" style="margin-top:14px"><h3 style="margin-top:0">Call task talking points (Tier-A)</h3><div class="script">${esc(M.call.map(x => '• ' + x).join('\n'))}</div></section></div>
  <div><section class="card"><h3 style="margin-top:0">Postcard front</h3><div class="script">${esc(M.letter)}</div><h3>Text</h3><div class="script">${esc(M.text)}</div><p class="small muted" style="margin-top:8px">Lofty variables like #lead_first_name# fill in when Lofty sends. The full email bodies live in your SOI Insider Smart Plans page.</p></section></div></div></div>`;
}
