/* ============================================================
   The two legs: Sphere (201 people -> $100K) and Expireds (listings)
   ============================================================ */
const soiUI = { tier: 'all', q: '', due: false, src: '', sort: 'due', limit: 150, sel: new Set() };
views.soi = (main) => {
  const s = S.settings.soi; const SOI = activeSOI(); const n = SOI.length;
  const gci = soiGCI(n); const need = Math.max(0, s.target - n); const h = sphereHealth();
  const byTier = TIERS.map(t => { const list = SOI.filter(c => c.tier === t); const ok = list.filter(c => overdueDays(c) <= 0).length; return { t, n: list.length, ok, pct: list.length ? Math.round(ok / list.length * 100) : 0 }; });
  const untiered = S.contacts.filter(c => !TIERS.includes(c.tier) && !c.dnc).length;
  const partners = S.contacts.filter(isPartner).length;
  const per = soiGCI(1);
  main.innerHTML = `<div class="pad">
  <div class="head"><div><div class="eyebrow">Leg 1 · Sphere of influence</div><h1>201 people who know, like and trust you</h1>
  <p class="lede">Keep <b>${s.target}+ people</b> in a real relationship and touch them on rhythm, and your sphere alone can produce about <b>${fmtK(soiGCI(s.target))} GCI</b> a year. Every person you add is worth about <b>${fmt$(per)}</b> a year.</p></div>
  <div class="inline"><button class="btn" data-act="import" data-kind="soi">Import SOI sheet</button><button class="btn pri" data-act="add-contact">+ Contact</button></div></div>
  <div class="split">
   <div>
    <div class="card"><div class="bigmeter"><b>${n}</b><div><div class="small"><b>${n >= s.target ? 'Target reached' : need + ' more people to reach ' + s.target}</b> · counts 1st, 2nd and 3rd+ tiers, not referral partners or do-not-contacts</div><div class="progress acc" style="margin-top:6px"><i style="width:${clamp(n / s.target * 100, 0, 100)}%"></i></div></div></div></div>
    <div class="cols3" style="margin-top:12px">${byTier.map(b => `<button class="card tile" data-act="soi-tier" data-t="${b.t}" style="cursor:pointer;text-align:left"><div class="inline"><span class="tier ${tierCls(b.t)}">${b.t}</span><span class="small muted">every ${s.cadence[b.t]} days</span></div><b style="font:800 1.7rem/1.1 var(--disp);margin-top:6px">${b.n}</b><span class="small muted">${b.pct}% touched on time</span><div class="progress" style="margin-top:4px"><i style="width:${b.pct}%"></i></div></button>`).join('')}</div>
    ${untiered ? `<p class="small" style="margin-top:8px"><span class="warn-t">${untiered} contacts have no tier.</span> <button class="linkb" data-act="soi-tier" data-t="none">Sort them now</button>: they don't count toward your ${s.target} until they do.</p>` : ''}
   </div>
   <div class="calc-out"><span>At ${n} people, your sphere should produce</span><b>${fmtK(gci)}</b><span>${(n * s.yieldPct / 100).toFixed(1)} closings a year · ${s.yieldPct}% of your sphere buys, sells or refers each year · ${fmtK(s.price)} average price · ${s.commPct}% commission</span><span><button class="linkb" style="color:#fff" data-act="go" data-to="goals">Change these assumptions</button></span></div>
  </div>
  <h2>Everyone in your sphere</h2>
  <div class="tools"><div class="chips">${[['all', 'All'], ['1st', '1st'], ['2nd', '2nd'], ['3rd+', '3rd+'], ['none', 'No tier'], ['partner', 'Referral partners']].map(([k, l]) => `<button class="chip${soiUI.tier === k ? ' on' : ''}" data-act="soi-tier" data-t="${k}">${l}</button>`).join('')}</div>
  <button class="chip${soiUI.due ? ' on' : ''}" data-act="soi-due">Overdue only</button>
  <input class="grow" type="search" id="soiq" placeholder="Search name, phone, tag, source" value="${esc(soiUI.q)}">
  <select id="soisort"><option value="due"${soiUI.sort === 'due' ? ' selected' : ''}>Most overdue</option><option value="name"${soiUI.sort === 'name' ? ' selected' : ''}>Last name</option><option value="tier"${soiUI.sort === 'tier' ? ' selected' : ''}>Tier</option><option value="bday"${soiUI.sort === 'bday' ? ' selected' : ''}>Next birthday</option></select></div>
  <div id="soibulk"></div><div id="soitable"></div>
  <p class="small muted" style="margin-top:8px">${partners} referral partners and ${S.contacts.filter(c => c.dnc).length} do-not-contacts are tracked but not counted. Change tier rhythms in Goals.</p>
  </div>`;
  $('#soiq').oninput = e => { soiUI.q = e.target.value; soiUI.limit = 150; drawSoiTable(); };
  $('#soisort').onchange = e => { soiUI.sort = e.target.value; drawSoiTable(); };
  drawSoiTable();
};
function soiFiltered() {
  const q = soiUI.q.toLowerCase().trim();
  let list = S.contacts.filter(c => {
    if (soiUI.tier === 'none') { if (TIERS.includes(c.tier)) return false; } else if (soiUI.tier === 'partner') { if (!isPartner(c)) return false; } else if (soiUI.tier !== 'all' && c.tier !== soiUI.tier) return false;
    if (soiUI.due && !(TIERS.includes(c.tier) && overdueDays(c) > 0)) return false;
    if (q && ![fullName(c), c.phone, c.email, c.tags, c.source, c.segment, c.address].join(' ').toLowerCase().includes(q)) return false;
    return true;
  });
  const by = { due: (a, b) => (TIERS.includes(b.tier) ? overdueDays(b) : -999) - (TIERS.includes(a.tier) ? overdueDays(a) : -999), name: (a, b) => (a.last || '').localeCompare(b.last || '') || (a.first || '').localeCompare(b.first || ''), tier: (a, b) => (TIERS.indexOf(a.tier) + 1 || 9) - (TIERS.indexOf(b.tier) + 1 || 9) || (a.last || '').localeCompare(b.last || ''), bday: (a, b) => (nextBirthday(a.birthday) || '9').localeCompare(nextBirthday(b.birthday) || '9') };
  return list.sort(by[soiUI.sort]);
}
function drawSoiTable() {
  const list = soiFiltered(); const shown = list.slice(0, soiUI.limit);
  $('#soitable').innerHTML = list.length ? `<div class="tablewrap"><table class="tbl"><thead><tr><th><input type="checkbox" id="soiall" aria-label="Select all shown"></th><th>Tier</th><th>Name</th><th>Phone</th><th>Last touch</th><th>Next due</th><th>Birthday</th><th>Source</th><th>Plan</th></tr></thead><tbody>${shown.map(c => {
    const od = TIERS.includes(c.tier) ? overdueDays(c) : null; const en = S.enroll.find(x => x.tid === c.id && x.status === 'active'); const p = en && byId('plans', en.planId);
    return `<tr class="click" data-act="open-contact" data-id="${c.id}"><td data-stop><input type="checkbox" class="soisel" value="${c.id}"${soiUI.sel.has(c.id) ? ' checked' : ''} aria-label="Select ${esc(fullName(c))}"></td><td data-stop><select data-field="tier" data-id="${c.id}" data-list="contacts" class="sm" aria-label="Tier"><option value=""></option>${TIERS.map(t => `<option${c.tier === t ? ' selected' : ''}>${t}</option>`).join('')}</select></td><td><b>${esc(fullName(c))}</b>${isPartner(c) ? ' <span class="tag acc">Partner</span>' : ''}${c.dnc ? ' <span class="tag crit">DNC</span>' : ''}</td><td>${c.phone ? `<a href="${telHref(c.phone)}" data-stop data-act="open-log" data-type="contact" data-id="${c.id}" data-kind="call">${esc(c.phone)}</a>` : '<span class="muted">—</span>'}</td><td>${ago(c.lastTouch)}</td><td>${od == null ? '<span class="muted">—</span>' : od > 0 ? `<span class="${c.tier === '1st' ? 'crit-t' : 'warn-t'}">${od}d overdue</span>` : niceDate(dueDate(c))}</td><td>${c.birthday ? niceDate(nextBirthday(c.birthday)) : '<span class="muted">—</span>'}</td><td>${esc(c.source || '')}</td><td class="small">${p ? esc(p.name) : ''}</td></tr>`;
  }).join('')}</tbody></table></div>${list.length > shown.length ? `<p style="margin-top:8px"><button class="btn sm" data-act="soi-more">Show ${Math.min(300, list.length - shown.length)} more of ${list.length - shown.length}</button></p>` : `<p class="small muted" style="margin-top:6px">${list.length} contacts</p>`}` : '<div class="rows"><p class="empty">No contacts match.</p></div>';
  const all = $('#soiall'); if (all) all.onchange = () => { shown.forEach(c => all.checked ? soiUI.sel.add(c.id) : soiUI.sel.delete(c.id)); drawSoiTable(); };
  $$('.soisel').forEach(x => x.onchange = () => { x.checked ? soiUI.sel.add(x.value) : soiUI.sel.delete(x.value); drawSoiBulk(); });
  drawSoiBulk();
}
function drawSoiBulk() {
  const n = soiUI.sel.size; const el = $('#soibulk'); if (!el) return;
  el.innerHTML = n ? `<div class="callout" style="margin-bottom:10px"><div class="inline"><b>${n} selected</b><select id="bulktier"><option value="">Set tier…</option>${TIERS.map(t => `<option>${t}</option>`).join('')}</select><select id="bulkplan"><option value="">Start plan…</option>${S.plans.filter(p => p.audience !== 'expired').map(p => `<option value="${p.id}">${esc(p.name)}</option>`).join('')}</select><button class="btn sm" data-act="soi-bulk-map">Show on map</button><button class="btn sm" data-act="soi-bulk-export">Export CSV</button><button class="btn sm ghost" data-act="soi-bulk-clear">Clear</button></div></div>` : '';
  if (!n) return;
  $('#bulktier').onchange = e => { const t = e.target.value; if (!t) return; S.contacts.forEach(c => { if (soiUI.sel.has(c.id)) c.tier = t; }); save(); toast(n + ' set to ' + t); rerender(); };
  $('#bulkplan').onchange = e => { const p = e.target.value; if (!p) return; const k = enroll(p, 'contact', [...soiUI.sel]); toast(k + ' started on ' + byId('plans', p).name); rerender(); };
}

/* ---------- Expireds ---------- */
const expUI = { st: 'open', q: '', phone: false, sort: 'score', sel: new Set() };
views.expireds = (main) => {
  const E = S.expireds; const by = k => E.filter(e => e.status === k).length; const yr = String(new Date().getFullYear());
  const f = expFunnel(); const s = S.settings.exp;
  const acts = S.acts.filter(a => a.type === 'expired' && daysBetween(a.at, today()) < 30);
  const calls = acts.filter(a => a.kind === 'call').length, convs = acts.filter(a => a.outcome === 'conv' || a.outcome === 'appt').length, appts = acts.filter(a => a.outcome === 'appt').length;
  const listings = S.deals.filter(d => d.type === 'listing' && d.source === 'Expired' && ['Signed', 'Active', 'Under contract', 'Closed'].includes(d.stage) && (d.created || '').startsWith(yr)).length;
  main.innerHTML = `<div class="pad">
  <div class="head"><div><div class="eyebrow">Leg 2 · Listings from expireds</div><h1>Expired listing outreach</h1>
  <p class="lede">These owners already raised their hand: they wanted to sell and it didn't happen. Call <b>the day it expires</b>, follow a 14-day plan, and win the listing. Listings keep you in business when the market slows.</p></div>
  <div class="inline"><button class="btn" data-act="import" data-kind="expired">Import MLS expireds</button><button class="btn pri" data-act="add-expired">+ Expired</button></div></div>
  <div class="tiles">${[['new', 'New: call today', 'crit'], ['working', 'Working'], ['talked', 'Talked to owner'], ['appt', 'Appointments set', 'acc']].map(([k, l, c]) => `<button class="tile ${c || ''}" data-act="exp-st" data-s="${k}"><b>${by(k)}</b><span>${l}</span></button>`).join('')}<div class="tile good"><b>${listings}</b><span>listings taken from expireds this year</span></div></div>
  <div class="cols2" style="margin-top:14px">
   <div class="card"><h3>Last 30 days</h3><ul class="funnel">${[['Calls made', calls, calls], ['Conversations', convs, calls], ['Appointments', appts, calls]].map(([l, v, mx]) => `<li><span>${l}</span><span class="bar"><i style="width:${mx ? v / mx * 100 : 0}%"></i></span><b>${v}</b></li>`).join('')}</ul><p class="small muted" style="margin-top:6px">${calls ? `${pct(convs / calls * 100)} of calls became conversations; ${convs ? pct(appts / convs * 100) : '0%'} of those became appointments.` : 'Log calls to see your conversion rates.'}</p></div>
   <div class="card"><h3>Your annual expired plan</h3><ul class="funnel">${[['Expireds worked', f.leads], ['Conversations', f.convs], ['Appointments', f.appts], ['Listings taken', f.listings], ['Listings sold', f.sold]].map(([l, v]) => `<li><span>${l}</span><span class="bar t2"><i style="width:${f.leads ? v / f.leads * 100 : 0}%"></i></span><b>${Math.round(v)}</b></li>`).join('')}</ul><p class="small" style="margin-top:6px">= <b>${fmtK(f.gci)} GCI</b> from ${s.perMonth} expireds a month. <button class="linkb" data-act="go" data-to="goals">Change assumptions</button></p></div>
  </div>
  <h2>Expired listings</h2>
  <div class="tools"><div class="chips">${[['open', 'Open'], ['new', 'New'], ['working', 'Working'], ['talked', 'Talked'], ['appt', 'Appt set'], ['listed', 'Listed'], ['dead', 'Dead / relisted'], ['all', 'All']].map(([k, l]) => `<button class="chip${expUI.st === k ? ' on' : ''}" data-act="exp-st" data-s="${k}">${l}</button>`).join('')}</div>
  <button class="chip${expUI.phone ? ' on' : ''}" data-act="exp-phone">Has phone</button><input class="grow" type="search" id="expq" placeholder="Search address, owner, city, MLS #" value="${esc(expUI.q)}">
  <select id="expsort"><option value="score"${expUI.sort === 'score' ? ' selected' : ''}>Best leads first</option><option value="date"${expUI.sort === 'date' ? ' selected' : ''}>Newest expired</option><option value="price"${expUI.sort === 'price' ? ' selected' : ''}>Highest price</option><option value="touch"${expUI.sort === 'touch' ? ' selected' : ''}>Longest since touched</option></select></div>
  <div id="expbulk"></div><div id="exptable"></div></div>`;
  $('#expq').oninput = e => { expUI.q = e.target.value; drawExpTable(); };
  $('#expsort').onchange = e => { expUI.sort = e.target.value; drawExpTable(); };
  drawExpTable();
};
function expFiltered() {
  const q = expUI.q.toLowerCase().trim();
  const list = S.expireds.filter(e => {
    if (expUI.st === 'open' && !['new', 'working', 'talked', 'appt'].includes(e.status)) return false;
    if (expUI.st === 'dead' && !['dead', 'relisted'].includes(e.status)) return false;
    if (!['open', 'all', 'dead'].includes(expUI.st) && e.status !== expUI.st) return false;
    if (expUI.phone && !e.phone) return false;
    if (q && ![e.address, e.city, e.zip, e.owner, e.mls, e.listAgent].join(' ').toLowerCase().includes(q)) return false;
    return true;
  });
  const by = { score: (a, b) => expScore(b) - expScore(a), date: (a, b) => (b.expDate || '').localeCompare(a.expDate || ''), price: (a, b) => (+b.price || 0) - (+a.price || 0), touch: (a, b) => (a.lastTouch || '').localeCompare(b.lastTouch || '') };
  return list.sort(by[expUI.sort]);
}
function drawExpTable() {
  const list = expFiltered();
  $('#exptable').innerHTML = list.length ? `<div class="tablewrap"><table class="tbl"><thead><tr><th><input type="checkbox" id="expall" aria-label="Select all"></th><th>Score</th><th>Address</th><th>Owner</th><th class="n">Was listed</th><th class="n">DOM</th><th>Expired</th><th>Phone</th><th>Status</th><th class="n">Tries</th><th>Last touch</th></tr></thead><tbody>${list.map(e => {
    const sc = expScore(e); const d = e.expDate ? daysBetween(e.expDate, today()) : null;
    return `<tr class="click" data-act="open-expired" data-id="${e.id}"><td data-stop><input type="checkbox" class="expsel" value="${e.id}"${expUI.sel.has(e.id) ? ' checked' : ''} aria-label="Select"></td><td><span class="score ${scoreCls(sc)}">${sc}</span></td><td><b>${esc(e.address)}</b><br><small class="muted">${esc([e.city, e.zip].filter(Boolean).join(' '))}</small></td><td>${esc(e.owner || '')}</td><td class="n">${e.price ? fmtK(e.price) : ''}</td><td class="n">${e.dom || ''}</td><td>${d == null ? '' : d <= 0 ? '<b class="crit-t">Today</b>' : d <= 3 ? `<b class="warn-t">${d}d ago</b>` : niceDate(e.expDate)}</td><td>${e.phone ? `<a href="${telHref(e.phone)}" data-stop data-act="open-log" data-type="expired" data-id="${e.id}" data-kind="call">${esc(e.phone)}</a>` : '<span class="muted">—</span>'}</td><td data-stop><select class="sm" data-field="status" data-id="${e.id}" data-list="expireds" aria-label="Status">${Object.entries(EXP_STATUS).map(([k, v]) => `<option value="${k}"${e.status === k ? ' selected' : ''}>${v}</option>`).join('')}</select></td><td class="n">${e.attempts || 0}</td><td>${ago(e.lastTouch)}</td></tr>`;
  }).join('')}</tbody></table></div><p class="small muted" style="margin-top:6px">${list.length} expireds. Score: freshness, a phone number, long days on market and price near your sweet spot push a lead up.</p>` : `<div class="rows"><p class="empty">No expireds here. Import your MLS expired list in Settings & import.</p></div>`;
  const all = $('#expall'); if (all) all.onchange = () => { list.forEach(e => all.checked ? expUI.sel.add(e.id) : expUI.sel.delete(e.id)); drawExpTable(); };
  $$('.expsel').forEach(x => x.onchange = () => { x.checked ? expUI.sel.add(x.value) : expUI.sel.delete(x.value); drawExpBulk(); });
  drawExpBulk();
}
function drawExpBulk() {
  const n = expUI.sel.size; const el = $('#expbulk'); if (!el) return;
  el.innerHTML = n ? `<div class="callout" style="margin-bottom:10px"><div class="inline"><b>${n} selected</b><select id="expbplan"><option value="">Start plan…</option>${S.plans.filter(p => p.audience !== 'contact').map(p => `<option value="${p.id}">${esc(p.name)}</option>`).join('')}</select><select id="expbst"><option value="">Set status…</option>${Object.entries(EXP_STATUS).map(([k, v]) => `<option value="${k}">${v}</option>`).join('')}</select><button class="btn sm pri" data-act="exp-route">Build door-knock route</button><button class="btn sm" data-act="exp-export">Export CSV</button><button class="btn sm ghost" data-act="exp-del">Delete</button><button class="btn sm ghost" data-act="exp-clear">Clear</button></div></div>` : '';
  if (!n) return;
  $('#expbplan').onchange = e => { if (!e.target.value) return; const k = enroll(e.target.value, 'expired', [...expUI.sel]); toast(k + ' started'); rerender(); };
  $('#expbst').onchange = e => { const v = e.target.value; if (!v) return; S.expireds.forEach(x => { if (expUI.sel.has(x.id)) x.status = v; }); save(); toast('Status updated'); rerender(); };
}

/* ---------- add forms ---------- */
function addContactForm() {
  const b = modal(`<h2>Add someone to your sphere</h2><form id="cf"><div class="grid2"><label class="f"><span>First name</span><input name="first" required></label><label class="f"><span>Last name</span><input name="last"></label><label class="f"><span>Phone</span><input name="phone" inputmode="tel"></label><label class="f"><span>Email</span><input name="email" type="email"></label><label class="f wide"><span>Address</span><input name="address"></label><label class="f"><span>Tier</span><select name="tier"><option>1st</option><option selected>2nd</option><option>3rd+</option></select></label><label class="f"><span>Birthday</span><input name="birthday" placeholder="MM/DD"></label><label class="f"><span>Source</span><input name="source" value="Nate SOI"></label><label class="f"><span>Start plan</span><select name="plan"><option value="">None</option>${S.plans.filter(p => p.audience !== 'expired').map(p => `<option value="${p.id}"${/welcome/i.test(p.name) ? ' selected' : ''}>${esc(p.name)}</option>`).join('')}</select></label></div><div class="mf"><button type="button" class="btn" data-x>Cancel</button><button class="btn pri">Add contact</button></div></form>`);
  b.querySelector('[data-x]').onclick = closeModal;
  $('#cf').onsubmit = e => { e.preventDefault(); const d = Object.fromEntries(new FormData(e.target)); const c = { id: uid(), first: d.first.trim(), last: d.last.trim(), phone: normPhone(d.phone), email: d.email.trim(), address: d.address.trim(), tier: d.tier, birthday: normDate(d.birthday), source: d.source.trim(), tags: '', lastTouch: '', created: today(), lat: null, lng: null }; S.contacts.push(c); if (d.plan) enroll(d.plan, 'contact', [c.id]); save(); closeModal(); toast('Added ' + fullName(c)); rerender(); };
}
function addExpiredForm() {
  const blitz = S.plans.find(p => p.audience === 'expired');
  const b = modal(`<h2>Add an expired listing</h2><form id="ef"><div class="grid2"><label class="f wide"><span>Address</span><input name="address" required></label><label class="f"><span>City</span><input name="city"></label><label class="f"><span>ZIP</span><input name="zip"></label><label class="f wide"><span>Owner</span><input name="owner"></label><label class="f"><span>Phone</span><input name="phone"></label><label class="f"><span>List price</span><input name="price" inputmode="numeric"></label><label class="f"><span>Days on market</span><input name="dom" inputmode="numeric"></label><label class="f"><span>Expired on</span><input name="expDate" type="date" value="${today()}"></label></div><label class="check"><input type="checkbox" name="blitz" checked> Start ${esc(blitz ? blitz.name : 'the expired plan')}</label><div class="mf"><button type="button" class="btn" data-x>Cancel</button><button class="btn pri">Add expired</button></div></form>`);
  b.querySelector('[data-x]').onclick = closeModal;
  $('#ef').onsubmit = e => { e.preventDefault(); const d = Object.fromEntries(new FormData(e.target)); const x = { id: uid(), address: d.address.trim(), city: d.city.trim(), zip: d.zip.trim(), owner: d.owner.trim(), phone: normPhone(d.phone), price: +String(d.price).replace(/[^\d.]/g, '') || 0, dom: +d.dom || 0, expDate: d.expDate, status: 'new', attempts: 0, lastTouch: '', lat: null, lng: null, created: today() }; S.expireds.push(x); if (d.blitz && blitz) enroll(blitz.id, 'expired', [x.id]); save(); closeModal(); toast('Added ' + x.address); rerender(); };
}
