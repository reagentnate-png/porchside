/* ============================================================
   The two legs: Sphere (201 people -> $100K) and Expireds (listings)
   ============================================================ */
const soiUI = { tier: 'all', q: '', due: false, src: '', sort: 'due', limit: 150, sel: new Set() };
const RH_WORDS = d => d <= 7 ? 'weekly' : d <= 14 ? 'every 2 weeks' : d <= 31 ? 'monthly' : d <= 92 ? 'quarterly' : 'yearly';
views.soi = (main) => {
  const s = S.settings.soi; const SOI = activeSOI(); const n = goalSOI().length; const others = SOI.length - n;
  const gci = soiGCI(n); const need = Math.max(0, s.target - n);
  const byTier = TIERS.map(t => { const list = SOI.filter(c => c.tier === t); const ok = list.filter(c => overdueDays(c) <= 0).length; const avg = list.length ? Math.round(list.reduce((a, c) => a + touchesThisYear(c).total, 0) / list.length) : 0; return { t, n: list.length, ok, pct: list.length ? Math.round(ok / list.length * 100) : 0, avg }; });
  const untiered = S.contacts.filter(c => !TIERS.includes(c.tier) && !c.dnc).length;
  const per = soiGCI(1); const goal = S.settings.touchGoal;
  const upcoming = S.events.filter(e => e.date >= today()).sort((a, b) => a.date.localeCompare(b.date));
  const past = S.events.filter(e => e.date < today()).sort((a, b) => b.date.localeCompare(a.date)).slice(0, 3);
  main.innerHTML = `<div class="pad">
  <div class="head"><div><div class="eyebrow">Leg one: your sphere of influence</div><h1>201 people who know, like and trust you</h1>
  <p class="lede">Keep <b>${s.target}+ first-tier people</b> on rhythm and your sphere alone can produce about <b>${fmtK(soiGCI(s.target))} GCI</b> a year. Your goal is ${goal} touches a year per person, counted from real history: what you log here and what Lofty reports from your linked account.</p></div>
  <div class="inline"><button class="btn" data-act="import" data-kind="soi">Import SOI sheet</button><button class="btn pri" data-act="add-contact">Add a contact</button></div></div>
  <div class="split">
   <div>
    <div class="card"><div class="bigmeter"><b>${n}</b><div><div class="small"><b>${n >= s.target ? 'Target reached' : need + ' more first-tier people to reach ' + s.target}</b>. Counts only your 1st tier (Tier A), not partners or do-not-contacts. Your ${others.toLocaleString()} 2nd and 3rd+ tier people stay on their rhythm but don't count toward the ${s.target}.</div><div class="progress acc" style="margin-top:6px"><i style="width:${clamp(n / s.target * 100, 0, 100)}%"></i></div></div></div></div>
    <div class="cols3" style="margin-top:12px">${byTier.map(b => { const r = S.settings.rhythm[b.t] || {}; return `<button class="card tile" data-act="soi-tier" data-t="${b.t}" style="cursor:pointer;text-align:left"><div class="inline"><span class="tier ${tierCls(b.t)}">${b.t}</span><span class="small muted">${b.t === '1st' ? 'Tier A' : b.t === '2nd' ? 'Tier B' : 'Tier C'}</span></div><b style="font:560 1.8rem/1.1 var(--disp);margin-top:6px">${b.n}</b><span class="small muted">${b.pct}% on rhythm · ${b.avg} touches each in the last 12 months</span><div class="progress" style="margin-top:4px"><i style="width:${b.pct}%"></i></div><span class="small" style="margin-top:6px;color:var(--ink)">${Object.entries(r).map(([k, d]) => `${BUCKETS[k].label.replace('Personal video or note', 'Video or note').replace('Social engagement', 'Social')} ${RH_WORDS(d)}`).join(' · ')}</span></button>`; }).join('')}</div>
    ${untiered ? `<p class="small" style="margin-top:8px"><span class="warn-t">${untiered} contacts have no tier.</span> <button class="linkb" data-act="soi-tier" data-t="none">Sort them now</button>. Only 1st tier counts toward your ${s.target}.</p>` : ''}
    ${dupeSummaryHtml()}
   </div>
   <div><div class="calc-out"><span>At ${n} first-tier ${n === 1 ? 'person' : 'people'}, your sphere should produce</span><b>${fmtK(gci)}</b><span>${(n * s.yieldPct / 100).toFixed(1)} closings a year: ${s.yieldPct}% of your sphere buys, sells or refers each year, at ${fmtK(s.price)} average and ${s.commPct}% commission. Each new first-tier person adds about ${fmt$(per)}.</span><span><button class="linkb" data-act="go" data-to="goals">Change these assumptions</button></span></div>
   <section class="card" style="margin-top:14px"><div class="inline" style="justify-content:space-between"><h3 style="margin:0">Events</h3><button class="btn sm" data-act="new-event">Plan an event</button></div>
   <p class="small muted" style="margin:4px 0 8px">One a quarter: spring shred or plant day, summer pop-up, fall client party, winter drive. Send invites from Lofty; track who comes here.</p>
   ${upcoming.length || past.length ? `<ul class="evlist">${[...upcoming, ...past].map(e => { const d = parseD(e.date); return `<li><div class="evdate"><small>${d.toLocaleDateString(undefined, { month: 'short' })}</small><b>${d.getDate()}</b></div><div style="flex:1;min-width:0"><b>${esc(e.name)}</b><div class="small muted">${e.date < today() ? `${(e.attended || []).length} came` : `${(e.rsvp || []).length} said yes of ${(e.invited || []).length} invited`}</div></div><button class="btn sm" data-act="open-event" data-id="${e.id}">${e.date < today() ? 'Attendance' : 'Guest list'}</button></li>`; }).join('')}</ul>` : '<p class="empty">No events yet.</p>'}</section></div>
  </div>
  <h2>Everyone in your sphere</h2>
  <div class="tools"><div class="chips">${[['all', 'All'], ['1st', '1st'], ['2nd', '2nd'], ['3rd+', '3rd+'], ['none', 'No tier'], ['owners5', 'Homeowners 5+ years'], ['renters', 'Renters'], ['past', 'Past clients'], ['raised', 'Raised a hand'], ['quiet', 'No touch in 30 days'], ['paused', `Paused (${S.contacts.filter(c => c.paused).length})`], ['lofty', 'From Lofty'], ...(S.contacts.some(c => c.sierraId) ? [['sierra', 'From Sierra']] : []), ['partner', 'Partners'], ...(S.contacts.some(isRecruit) ? [['recruit', `Agents who want in (${S.contacts.filter(isRecruit).length})`]] : []), ['hs', `High school (${S.contacts.filter(isHS).length})`], ['gonequiet', `Gone quiet (${S.contacts.filter(isQuiet).length})`], ['life', `Life events (${S.contacts.filter(c => lifeList(c).length).length})`]].map(([k, l]) => `<button class="chip${soiUI.tier === k ? ' on' : ''}" data-act="soi-tier" data-t="${k}">${l}</button>`).join('')}</div>
  <button class="chip${soiUI.due ? ' on' : ''}" data-act="soi-due">Past due only</button>
  <input class="grow" type="search" id="soiq" placeholder="Search name, phone, tag, source" value="${esc(soiUI.q)}">
  <select id="soisrc" aria-label="Lead source"><option value="">Every source</option>${[...new Set(S.contacts.map(c => leadSource(c, 'contact')).filter(Boolean))].sort().map(x => `<option${soiUI.src === x ? ' selected' : ''}>${esc(x)}</option>`).join('')}</select>
  <select id="soisort"><option value="due"${soiUI.sort === 'due' ? ' selected' : ''}>Most past due</option><option value="tier"${soiUI.sort === 'tier' ? ' selected' : ''}>Tier</option><option value="name"${soiUI.sort === 'name' ? ' selected' : ''}>Last name</option><option value="touches"${soiUI.sort === 'touches' ? ' selected' : ''}>Fewest touches this year</option><option value="bday"${soiUI.sort === 'bday' ? ' selected' : ''}>Next birthday</option><option value="move"${soiUI.sort === 'move' ? ' selected' : ''}>Most likely to move</option></select></div>
  <div id="soibulk"></div><div id="soidupe"></div><div id="soitable"></div>
  <p class="small muted" style="margin-top:8px">Smart lists match the ones in your Lofty playbook. Change tier rhythms in Goals.</p>
  </div>`;
  $('#soiq').oninput = e => { soiUI.q = e.target.value; soiUI.limit = 150; drawSoiTable(); };
  $('#soisort').onchange = e => { soiUI.sort = e.target.value; drawSoiTable(); };
  $('#soisrc').onchange = e => { soiUI.src = e.target.value; soiUI.limit = 150; drawSoiTable(); };
  drawSoiTable();
};
function soiFiltered() {
  const q = soiUI.q.toLowerCase().trim(); const t30 = addDays(today(), -30);
  const F = { all: () => true, none: c => !TIERS.includes(c.tier), partner: isPartner, recruit: isRecruit, hs: c => isHS(c), gonequiet: c => isQuiet(c), life: c => lifeList(c).length > 0, owners5: c => c.homeowner === true && (yearsOwned(c) || 0) >= 5, renters: c => c.homeowner === false, past: c => !!c.pastClient, raised: c => !!c.handoff, paused: c => !!c.paused, lofty: c => c.source === 'Lofty', sierra: c => !!c.sierraId, quiet: c => TIERS.includes(c.tier) && !c.paused && (!c.lastTouch || c.lastTouch < t30) };
  let list = S.contacts.filter(c => {
    if (F[soiUI.tier]) { if (!F[soiUI.tier](c)) return false; } else if (c.tier !== soiUI.tier) return false;
    if (soiUI.due && !(TIERS.includes(c.tier) && overdueDays(c) > 0)) return false;
    if (soiUI.src && leadSource(c, 'contact') !== soiUI.src) return false;
    if (q && ![fullName(c), ...allPhones(c), allPhones(c).map(p => p.replace(/\D/g, '')).join(' '), c.email, c.tags, c.source, c.segment, c.address].join(' ').toLowerCase().includes(q)) return false;
    return true;
  });
  const od = c => TIERS.includes(c.tier) ? overdueDays(c) : -999;
  const by = { due: (a, b) => od(b) - od(a), name: (a, b) => (a.last || '').localeCompare(b.last || '') || (a.first || '').localeCompare(b.first || ''), tier: (a, b) => (TIERS.indexOf(a.tier) + 1 || 9) - (TIERS.indexOf(b.tier) + 1 || 9) || (a.last || '').localeCompare(b.last || ''), touches: (a, b) => touchesThisYear(a).mine - touchesThisYear(b).mine, bday: (a, b) => (nextBirthday(a.birthday) || '9').localeCompare(nextBirthday(b.birthday) || '9'), move: (a, b) => sphereScore(b).score - sphereScore(a).score };
  return list.sort(by[soiUI.sort] || by.due);
}
function drawSoiTable() {
  const list = soiFiltered(); const shown = list.slice(0, soiUI.limit); const goal = S.settings.touchGoal;
  const dz = $('#soidupe'); if (dz) dz.innerHTML = (soiUI.tier === 'hs' ? reunionHtml() : '') + (soiUI.q.trim().length >= 2 ? dupeSearchHtml(list) : '');
  $('#soitable').innerHTML = list.length ? `<div class="tablewrap"><table class="tbl"><thead><tr><th><input type="checkbox" id="soiall" aria-label="Select all shown"></th><th>Tier</th><th>Name</th><th>Phone</th><th>Next touch</th><th class="n">Touches / yr</th><th>Birthday</th><th>In Lofty</th></tr></thead><tbody>${shown.map(c => {
    const nd = TIERS.includes(c.tier) ? nextDue(c) : null; const n = nd ? daysBetween(nd.due, today()) : null; const ty = touchesThisYear(c);
    return `<tr class="click" data-act="open-contact" data-id="${c.id}"><td data-stop><input type="checkbox" class="soisel" value="${c.id}"${soiUI.sel.has(c.id) ? ' checked' : ''} aria-label="Select ${esc(fullName(c))}"></td><td data-stop><select data-field="tier" data-id="${c.id}" data-list="contacts" class="sm" aria-label="Tier"><option value=""></option>${TIERS.map(t => `<option${c.tier === t ? ' selected' : ''}>${t}</option>`).join('')}</select></td><td><b>${esc(fullName(c))}</b>${isQuiet(c) ? ` <span class="tag warn" title="Gone quiet on ${quietWords(quietList(c))}">Quiet</span>` : ''}${c.pastClient ? ' <span class="tag good">Past client</span>' : ''}${isPartner(c) ? ' <span class="tag acc">Partner</span>' : ''}${c.dnc ? ' <span class="tag crit">DNC</span>' : ''}</td><td>${c.phone ? `${okPhones('contact', c)[0] ? `<a href="${telHref(okPhones('contact', c)[0])}" data-stop data-act="open-log" data-type="contact" data-id="${c.id}" data-kind="call">${esc(okPhones('contact', c)[0])}</a>` : `<span class="muted" title="${dncWhy(c, c.phone)}">${esc(c.phone)}</span>`}${allPhones(c).length > 1 ? ` <span class="small muted" title="${esc(allPhones(c).slice(1).join(', '))}">+${allPhones(c).length - 1}</span>` : ''}` : '<span class="muted">—</span>'}</td><td>${c.paused ? '<span class="tag warn">Paused</span>' : nd ? `${BUCKETS[nd.b].label.replace('Personal video or note', 'Video or note')}: ${n > 0 ? `<span class="${c.tier === '1st' ? 'crit-t' : 'warn-t'}">${n}d past due</span>` : n === 0 ? 'today' : niceDate(nd.due)}` : '<span class="muted">—</span>'}</td><td class="n">${TIERS.includes(c.tier) ? `<span class="${ty.total >= goal ? 'good-t' : ''}">${ty.total}</span>` : ''}</td><td>${c.birthday ? niceDate(nextBirthday(c.birthday)) : '<span class="muted">—</span>'}</td><td class="small">${c.handoff ? `<span class="tag${c.handoff === 'pending' ? ' acc' : ''}">${(c.paths || [c.path]).map(p => PATHS[p]).join(' + ')}${c.handoff === 'pending' ? ': to send' : ''}</span>` : c.lofty === false ? '<span class="muted">Off</span>' : 'Insider Year'}</td></tr>`;
  }).join('')}</tbody></table></div>${list.length > shown.length ? `<p style="margin-top:8px"><button class="btn sm" data-act="soi-more">Show ${Math.min(300, list.length - shown.length)} more of ${list.length - shown.length}</button></p>` : `<p class="small muted" style="margin-top:6px">${list.length} contacts</p>`}` : '<div class="rows"><p class="empty">No one matches.</p></div>';
  const all = $('#soiall'); if (all) all.onchange = () => { shown.forEach(c => all.checked ? soiUI.sel.add(c.id) : soiUI.sel.delete(c.id)); drawSoiTable(); };
  $$('.soisel').forEach(x => x.onchange = () => { x.checked ? soiUI.sel.add(x.value) : soiUI.sel.delete(x.value); drawSoiBulk(); });
  drawSoiBulk();
}
/* ---------- events ---------- */
function eventForm() {
  const kinds = ['Spring shred or plant day', 'Summer pop-up', 'Fall client party', 'Winter charity drive', 'Homebuyer class', 'Other'];
  const b = modal(`<h2>Plan an event</h2><form id="evf"><div class="grid2"><label class="f wide"><span>Name</span><input name="name" required placeholder="Spring plant day"></label><label class="f"><span>Kind</span><select name="kind">${kinds.map(k => `<option>${k}</option>`).join('')}</select></label><label class="f"><span>Date</span><input type="date" name="date" required></label><label class="f"><span>Starts</span><input type="time" name="time"></label><label class="f"><span>Ends</span><input type="time" name="end"></label><label class="f"><span>Place name</span><input name="place" placeholder="Heritage Park"></label><label class="f"><span>Address</span><input name="address"></label><label class="f wide"><span>About the event (shows on the RSVP page)</span><textarea name="about" rows="3"></textarea></label></div>
  <h3>Invite</h3><div class="inline">${TIERS.map(t => `<label class="chip-check"><input type="checkbox" name="tier" value="${t}"${t !== '3rd+' ? ' checked' : ''}> ${t} (${activeSOI().filter(c => c.tier === t).length})</label>`).join('')}</div>
  <p class="small muted" style="margin-top:8px">After you save, publish a free RSVP page and share its link anywhere. RSVPs land on the guest list; mark who came and everyone who comes gets a face-to-face touch.</p>
  <div class="mf"><button type="button" class="btn" data-x>Cancel</button><button class="btn pri">Save event</button></div></form>`);
  b.querySelector('[data-x]').onclick = closeModal;
  $('#evf').onsubmit = e => { e.preventDefault(); const fd = new FormData(e.target); const tiers = fd.getAll('tier'); const nev = { id: uid(), name: String(fd.get('name')).trim(), kind: fd.get('kind'), date: fd.get('date'), time: fd.get('time') || '', end: fd.get('end') || '', place: String(fd.get('place') || '').trim(), address: String(fd.get('address') || '').trim(), about: String(fd.get('about') || '').trim(), ...(fd.get('kind') === 'Homebuyer class' ? { interest: true, askPhone: true } : {}), invited: activeSOI().filter(c => tiers.includes(c.tier)).map(c => c.id), rsvp: [], attended: [] }; S.events.push(nev); save(); closeModal(); toast('Event saved'); rerender(); openEvent(nev.id); };
}
function openEvent(id) {
  const e = byId('events', id); if (!e) return; const past = e.date < today();
  const people = e.invited.map(i => byId('contacts', i)).filter(Boolean).sort((a, b) => TIERS.indexOf(a.tier) - TIERS.indexOf(b.tier) || (a.last || '').localeCompare(b.last || ''));
  const b = modal(`<h2>${esc(e.name)}</h2><p class="muted">${e.giveaway ? `Giveaway · winner drawn ${parseD(e.date).toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' })} · ${people.length} entered` : `${parseD(e.date).toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' })} · ${people.length} invited`}</p>
  ${eventDetailsHtml(e)}
  <input type="search" id="evq" placeholder="${e.giveaway ? 'Find an entrant' : 'Find a guest'}" style="width:100%;margin:10px 0">
  <ul class="attlist" id="evl">${people.map(c => `<li data-n="${esc(fullName(c).toLowerCase())}"><span><span class="tier ${tierCls(c.tier)}" style="margin-right:6px">${c.tier}</span>${esc(fullName(c))}</span>${e.giveaway ? `<span class="small muted">${(e.web || []).some(w => w.cid === c.id && w.isNew) ? 'New to your sphere' : 'Already in your sphere'}</span>` : `<label class="check small"><input type="checkbox" data-rsvp="${c.id}"${e.rsvp.includes(c.id) ? ' checked' : ''}> Said yes</label><label class="check small"><input type="checkbox" data-att="${c.id}"${e.attended.includes(c.id) ? ' checked' : ''}> Came</label>`}</li>`).join('')}</ul>
  <div class="mf"><button class="btn ghost" data-del>Delete event</button><button class="btn pri" data-x>Done</button></div>`, { wide: true });
  b.dataset.event = e.id; pullRsvps(true);
  $('#evq').oninput = ev => { const q = ev.target.value.toLowerCase(); $$('#evl li').forEach(li => li.hidden = q && !li.dataset.n.includes(q)); };
  $$('[data-rsvp]', b).forEach(x => x.onchange = () => { const i = x.dataset.rsvp; e.rsvp = e.rsvp.filter(y => y !== i); if (x.checked) e.rsvp.push(i); save(); });
  $$('[data-att]', b).forEach(x => x.onchange = () => { const i = x.dataset.att; e.attended = e.attended.filter(y => y !== i);
    S.acts = S.acts.filter(a => !(a.kind === 'event' && a.tid === i && a.note === e.name)); if (x.checked) { e.attended.push(i); S.acts.unshift({ id: uid(), at: e.date <= today() ? e.date : today(), ts: Date.now(), type: 'contact', tid: i, kind: 'event', outcome: 'attended', note: e.name }); const c = byId('contacts', i); if (c && (!c.lastTouch || c.lastTouch < e.date)) c.lastTouch = e.date; } bumpRhythm(); save(); });
  b.querySelector('[data-x]').onclick = () => { closeModal(); rerender(); };
  b.querySelector('[data-del]').onclick = () => { closeModal(); confirmBox(`Delete "${esc(e.name)}"? Attendance touches already logged stay.`, 'Delete event', () => { S.events = S.events.filter(x => x.id !== id); save(); rerender(); }); };
}
function drawSoiBulk() {
  const n = soiUI.sel.size; const el = $('#soibulk'); if (!el) return;
  el.innerHTML = n ? `<div class="callout" style="margin-bottom:10px"><div class="inline"><b>${n} selected</b><select id="bulktier"><option value="">Set tier…</option>${TIERS.map(t => `<option>${t}</option>`).join('')}</select><select id="bulkplan"><option value="">Start plan…</option>${S.plans.filter(p => p.audience !== 'expired').map(p => `<option value="${p.id}">${esc(p.name)}</option>`).join('')}</select>${n === 2 ? '<button class="btn sm pri" data-act="soi-bulk-merge">Merge these 2</button>' : ''}<button class="btn sm" data-act="soi-bulk-hs">Tag high school</button><button class="btn sm" data-act="soi-bulk-map">Show on map</button><button class="btn sm" data-act="soi-bulk-export">Export CSV</button><button class="btn sm ghost" data-act="soi-bulk-clear">Clear</button></div></div>` : '';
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
  const listings = S.deals.filter(d => d.type === 'listing' && d.source === 'Expired' && [...PREP_STAGES, ...PENDING_STAGES, 'Closed'].includes(d.stage) && (d.created || '').startsWith(yr)).length;
  main.innerHTML = `<div class="pad">
  <div class="head"><div><div class="eyebrow">Leg two: listings from expireds</div><h1>Expired listing outreach</h1>
  <p class="lede">These owners wanted to sell and it didn't happen. Start with <b>a letter or a knock</b>, tap <b>They raised a hand</b> when one answers, and they go to the top of your call list. Listings keep you in business when the market slows.</p></div>
  <div class="inline"><button class="btn" data-act="import" data-kind="expired">Import MLS expireds</button><button class="btn pri" data-act="add-expired">Add an expired</button></div></div>
  <div class="tiles">${[['new', 'New: call today', 'crit'], ['working', 'Working'], ['talked', 'Talked to owner'], ['appt', 'Appointments set', 'acc']].map(([k, l, c]) => `<button class="tile ${c || ''}" data-act="exp-st" data-s="${k}"><b>${by(k)}</b><span>${l}</span></button>`).join('')}<div class="tile good"><b>${listings}</b><span>listings taken from expireds this year</span></div></div>
  <div class="cols2" style="margin-top:14px">
   <div class="card"><h3>Last 30 days</h3><ul class="funnel">${[['Calls made', calls, calls], ['Conversations', convs, calls], ['Appointments', appts, calls]].map(([l, v, mx]) => `<li><span>${l}</span><span class="bar"><i style="width:${mx ? v / mx * 100 : 0}%"></i></span><b>${v}</b></li>`).join('')}</ul><p class="small muted" style="margin-top:6px">${calls ? `${pct(convs / calls * 100)} of calls became conversations; ${convs ? pct(appts / convs * 100) : '0%'} of those became appointments.` : 'Log calls to see your conversion rates.'}</p></div>
   <div class="card"><h3>Your annual expired plan</h3><ul class="funnel">${[['Expireds worked', f.leads], ['Conversations', f.convs], ['Appointments', f.appts], ['Listings taken', f.listings], ['Listings sold', f.sold]].map(([l, v]) => `<li><span>${l}</span><span class="bar t2"><i style="width:${f.leads ? v / f.leads * 100 : 0}%"></i></span><b>${Math.round(v)}</b></li>`).join('')}</ul><p class="small" style="margin-top:6px">= <b>${fmtK(f.gci)} GCI</b> from ${s.perMonth} expireds a month. <button class="linkb" data-act="go" data-to="goals">Change assumptions</button></p></div>
  </div>
  ${expDupeSummaryHtml()}
  <h2>Expired listings</h2>
  <div class="tools"><div class="chips">${[['open', 'Open'], ['new', 'New'], ['working', 'Working'], ['talked', 'Talked'], ['appt', 'Appt set'], ['listed', 'Listed'], ['dead', 'Dead / relisted'], ['all', 'All']].map(([k, l]) => `<button class="chip${expUI.st === k ? ' on' : ''}" data-act="exp-st" data-s="${k}">${l}</button>`).join('')}</div>
  <button class="chip${expUI.phone ? ' on' : ''}" data-act="exp-phone">Has phone</button><input class="grow" type="search" id="expq" placeholder="Search address, owner, city, MLS #" value="${esc(expUI.q)}">
  <select id="expsort"><option value="score"${expUI.sort === 'score' ? ' selected' : ''}>Best leads first</option><option value="date"${expUI.sort === 'date' ? ' selected' : ''}>Newest expired</option><option value="price"${expUI.sort === 'price' ? ' selected' : ''}>Highest price</option><option value="touch"${expUI.sort === 'touch' ? ' selected' : ''}>Longest since touched</option></select></div>
  <div id="expbulk"></div><div id="expdupe"></div><div id="exptable"></div></div>`;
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
    if (expUI.phone && !allPhones(e).length) return false;
    if (q && ![e.address, e.city, e.zip, e.owner, e.mls, e.listAgent, e.tags, ...allPhones(e), allPhones(e).map(p => p.replace(/\D/g, '')).join(' ')].join(' ').toLowerCase().includes(q)) return false;
    return true;
  });
  const by = { score: (a, b) => expScore(b) - expScore(a), date: (a, b) => (b.expDate || '').localeCompare(a.expDate || ''), price: (a, b) => (+b.price || 0) - (+a.price || 0), touch: (a, b) => (a.lastTouch || '').localeCompare(b.lastTouch || '') };
  return list.sort(by[expUI.sort]);
}
function drawExpTable() {
  const list = expFiltered();
  const xd = $('#expdupe'); if (xd) xd.innerHTML = expUI.q.trim().length >= 2 ? expSearchDupeHtml(list) : '';
  $('#exptable').innerHTML = list.length ? `<div class="tablewrap"><table class="tbl"><thead><tr><th><input type="checkbox" id="expall" aria-label="Select all"></th><th>Score</th><th>Address</th><th>Owner</th><th class="n">Was listed</th><th class="n">DOM</th><th>Expired</th><th>Phone</th><th>Status</th><th class="n">Tries</th><th>Last touch</th></tr></thead><tbody>${list.map(e => {
    const sc = expScore(e); const d = e.expDate ? daysBetween(e.expDate, today()) : null;
    return `<tr class="click" data-act="open-expired" data-id="${e.id}"><td data-stop><input type="checkbox" class="expsel" value="${e.id}"${expUI.sel.has(e.id) ? ' checked' : ''} aria-label="Select"></td><td><span class="score ${scoreCls(sc)}">${sc}</span></td><td><b>${esc(e.address)}</b><br><small class="muted">${esc([e.city, e.zip].filter(Boolean).join(' '))}</small></td><td>${esc(e.owner || '')}</td><td class="n">${e.price ? fmtK(e.price) : ''}</td><td class="n">${e.dom || ''}</td><td>${d == null ? '' : d <= 0 ? '<b class="crit-t">Today</b>' : d <= 3 ? `<b class="warn-t">${d}d ago</b>` : niceDate(e.expDate)}</td><td>${e.phone ? `${okPhones('expired', e)[0] ? `<a href="${telHref(okPhones('expired', e)[0])}" data-stop data-act="open-log" data-type="expired" data-id="${e.id}" data-kind="call">${esc(okPhones('expired', e)[0])}</a>` : `<span class="muted" title="${dncWhy(e, e.phone)}">${esc(e.phone)}</span>`}${allPhones(e).length > 1 ? ` <span class="small muted" title="${esc(allPhones(e).slice(1).join(', '))}">+${allPhones(e).length - 1}</span>` : ''}` : '<span class="muted">—</span>'}</td><td data-stop><select class="sm" data-field="status" data-id="${e.id}" data-list="expireds" aria-label="Status">${Object.entries(EXP_STATUS).map(([k, v]) => `<option value="${k}"${e.status === k ? ' selected' : ''}>${v}</option>`).join('')}</select></td><td class="n">${e.attempts || 0}</td><td>${ago(e.lastTouch)}</td></tr>`;
  }).join('')}</tbody></table></div><p class="small muted" style="margin-top:6px">${list.length} expireds. Score: freshness, a phone number, long days on market and price near your sweet spot push a lead up.</p>` : `<div class="rows"><p class="empty">No expireds here. Import your MLS expired list in Settings & import.</p></div>`;
  const all = $('#expall'); if (all) all.onchange = () => { list.forEach(e => all.checked ? expUI.sel.add(e.id) : expUI.sel.delete(e.id)); drawExpTable(); };
  $$('.expsel').forEach(x => x.onchange = () => { x.checked ? expUI.sel.add(x.value) : expUI.sel.delete(x.value); drawExpBulk(); });
  drawExpBulk();
}
function drawExpBulk() {
  const n = expUI.sel.size; const el = $('#expbulk'); if (!el) return;
  el.innerHTML = n ? `<div class="callout" style="margin-bottom:10px"><div class="inline"><b>${n} selected</b><select id="expbplan"><option value="">Start plan…</option>${S.plans.filter(p => p.audience !== 'contact').map(p => `<option value="${p.id}">${esc(p.name)}</option>`).join('')}</select><select id="expbst"><option value="">Set status…</option>${Object.entries(EXP_STATUS).map(([k, v]) => `<option value="${k}">${v}</option>`).join('')}</select>${n === 2 ? '<button class="btn sm pri" data-act="exp-bulk-merge">Merge these 2</button>' : ''}<button class="btn sm pri" data-act="exp-route">Build door-knock route</button><button class="btn sm" data-act="exp-export">Export CSV</button><button class="btn sm ghost" data-act="exp-del">Delete</button><button class="btn sm ghost" data-act="exp-clear">Clear</button></div></div>` : '';
  if (!n) return;
  $('#expbplan').onchange = e => { if (!e.target.value) return; const k = enroll(e.target.value, 'expired', [...expUI.sel]); toast(k + ' started'); rerender(); };
  $('#expbst').onchange = e => { const v = e.target.value; if (!v) return; S.expireds.forEach(x => { if (expUI.sel.has(x.id)) x.status = v; }); save(); toast('Status updated'); rerender(); };
}

/* ---------- add forms ---------- */
function addContactForm() {
  const b = modal(`<h2>Add someone to your sphere</h2><form id="cf"><div class="grid2"><label class="f"><span>First name</span><input name="first" required></label><label class="f"><span>Last name</span><input name="last"></label><label class="f"><span>Phone</span><input name="phone" inputmode="tel"></label><label class="f"><span>Email</span><input name="email" type="email"></label><label class="f wide"><span>Address</span><input name="address"></label><label class="f"><span>Tier</span><select name="tier"><option>1st</option><option selected>2nd</option><option>3rd+</option></select></label><label class="f"><span>Birthday</span><input name="birthday" placeholder="MM/DD"></label><label class="f"><span>Source</span><input name="source" value="Nate SOI"></label><label class="f"><span>Start plan</span><select name="plan"><option value="">None</option>${S.plans.filter(p => p.audience !== 'expired').map(p => `<option value="${p.id}"${/welcome/i.test(p.name) ? ' selected' : ''}>${esc(p.name)}</option>`).join('')}</select></label></div><div class="mf"><button type="button" class="btn" data-x>Cancel</button><button class="btn pri">Add contact</button></div></form>`);
  b.querySelector('[data-x]').onclick = closeModal;
  $('#cf').onsubmit = e => { e.preventDefault(); const d = Object.fromEntries(new FormData(e.target)); const c = { id: uid(), first: d.first.trim(), last: d.last.trim(), phone: '', email: d.email.trim(), address: d.address.trim(), tier: d.tier, birthday: normDate(d.birthday), source: d.source.trim(), tags: '', lastTouch: '', created: today(), lat: null, lng: null }; setPhones(c, [d.phone]); S.contacts.push(c); if (d.plan) enroll(d.plan, 'contact', [c.id]); save(); closeModal(); toast('Added ' + fullName(c)); rerender(); };
}
function addExpiredForm() {
  const blitz = S.plans.find(p => p.audience === 'expired');
  const b = modal(`<h2>Add an expired listing</h2><form id="ef"><div class="grid2"><label class="f wide"><span>Address</span><input name="address" required></label><label class="f"><span>City</span><input name="city"></label><label class="f"><span>ZIP</span><input name="zip"></label><label class="f wide"><span>Owner</span><input name="owner"></label><label class="f"><span>Phone</span><input name="phone"></label><label class="f"><span>List price</span><input name="price" inputmode="numeric"></label><label class="f"><span>Days on market</span><input name="dom" inputmode="numeric"></label><label class="f"><span>Expired on</span><input name="expDate" type="date" value="${today()}"></label></div><label class="check"><input type="checkbox" name="blitz" checked> Start ${esc(blitz ? blitz.name : 'the expired plan')}</label><div class="mf"><button type="button" class="btn" data-x>Cancel</button><button class="btn pri">Add expired</button></div></form>`);
  b.querySelector('[data-x]').onclick = closeModal;
  $('#ef').onsubmit = e => { e.preventDefault(); const d = Object.fromEntries(new FormData(e.target)); const x = { id: uid(), address: d.address.trim(), city: d.city.trim(), zip: d.zip.trim(), owner: d.owner.trim(), phone: '', price: +String(d.price).replace(/[^\d.]/g, '') || 0, dom: +d.dom || 0, expDate: d.expDate, status: 'new', attempts: 0, lastTouch: '', lat: null, lng: null, created: today() }; setPhones(x, [d.phone]); S.expireds.push(x); if (d.blitz && blitz) enroll(blitz.id, 'expired', [x.id]); save(); closeModal(); toast('Added ' + x.address); rerender(); };
}
