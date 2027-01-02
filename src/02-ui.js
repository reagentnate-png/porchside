/* ============================================================
   Shell, router, shared UI (toast, modal, drawers, logging), Today
   ============================================================ */
const ICONS = {
  today: '<path d="M4 6h16M4 12h10M4 18h7"/><circle cx="18" cy="16" r="3"/>',
  soi: '<circle cx="12" cy="12" r="3"/><circle cx="12" cy="12" r="7"/><circle cx="12" cy="12" r="10.5" stroke-dasharray="2 3"/>',
  expireds: '<path d="M4 11l8-7 8 7v9H4z"/><path d="M9 15l6 4M15 15l-6 4"/>',
  pipeline: '<rect x="3" y="4" width="5" height="16" rx="1"/><rect x="10" y="4" width="5" height="11" rx="1"/><rect x="17" y="4" width="4" height="7" rx="1"/>',
  map: '<path d="M9 4l-6 2v14l6-2 6 2 6-2V4l-6 2z"/><path d="M9 4v14M15 6v14"/>',
  plans: '<circle cx="6" cy="6" r="2"/><circle cx="6" cy="18" r="2"/><circle cx="18" cy="12" r="2"/><path d="M8 6h4a4 4 0 014 4v0M8 18h4a4 4 0 004-4"/>',
  goals: '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1.5"/>',
  settings: '<circle cx="12" cy="12" r="3"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3M4.9 4.9l2.1 2.1M17 17l2.1 2.1M4.9 19.1L7 17M17 7l2.1-2.1"/>'
};
const NAV = [['today', 'Today'], ['soi', 'Your sphere'], ['expireds', 'Expireds'], ['pipeline', 'Pipeline'], ['map', 'Map & routes'], ['plans', 'Touch plans'], ['goals', 'Goals'], ['settings', 'Settings & import']];
const SHORT = { soi: 'Sphere', map: 'Map', plans: 'Plans' };
const ico = k => `<svg viewBox="0 0 24 24" aria-hidden="true">${ICONS[k] || ''}</svg>`;
const STEP_ICO = { call: '<path d="M5 4h4l2 5-2.5 1.5a11 11 0 005 5L15 13l5 2v4a2 2 0 01-2 2A16 16 0 013 6a2 2 0 012-2"/>', text: '<path d="M4 5h16v11H8l-4 4z"/>', email: '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="M3 7l9 6 9-6"/>', mailer: '<rect x="3" y="6" width="18" height="12" rx="1"/><path d="M15 9h3v3h-3z"/>', popby: '<rect x="4" y="9" width="16" height="11" rx="1"/><path d="M12 9v11M4 13h16M12 9c-2-4-6-4-6-1s6 1 6 1 6 2 6-1-4-3-6 1"/>', doorknock: '<path d="M6 21V3h12v18"/><circle cx="14.5" cy="12" r="1"/>', social: '<path d="M12 20s-7-4.5-7-10a4 4 0 017-2.6A4 4 0 0119 10c0 5.5-7 10-7 10"/>', task: '<path d="M4 12l5 5L20 6"/>', meeting: '<circle cx="9" cy="8" r="3"/><circle cx="17" cy="9" r="2.5"/><path d="M3 20c0-3.5 3-6 6-6s6 2.5 6 6M15 14c3 0 6 2 6 5"/>', note: '<path d="M5 4h10l4 4v12H5z"/><path d="M8 12h8M8 16h5"/>' };
const sico = k => `<span class="ni n-${k}"><svg viewBox="0 0 24 24">${STEP_ICO[k] || STEP_ICO.task}</svg></span>`;

let route = 'today', routeArg = '';
const views = {};
function go(r, arg) { location.hash = '#/' + r + (arg ? '/' + encodeURIComponent(arg) : ''); }
function readHash() { const p = location.hash.replace(/^#\/?/, '').split('/'); route = NAV.some(n => n[0] === p[0]) || (p[0] === 'admin' && typeof isAdmin === 'function' && isAdmin()) ? p[0] : 'today'; routeArg = p[1] ? decodeURIComponent(p[1]) : ''; }
function navCounts() {
  return { today: todayItems().total, expireds: S.expireds.filter(e => e.status === 'new').length, soi: activeSOI().filter(c => overdueDays(c) > 0).length };
}
function renderNav() {
  const cnt = navCounts();
  const html = NAV.map(([k, label]) => `<a class="nav-i${route === k ? ' on' : ''}" href="#/${k}">${ico(k)}<span>${label}</span>${cnt[k] ? `<b>${cnt[k] > 999 ? '999+' : cnt[k]}</b>` : ''}</a>`).join('');
  $('#nav').innerHTML = html;
  $('#bottom').innerHTML = NAV.filter(n => n[0] !== 'settings').map(([k, label]) => `<a class="nav-i${route === k ? ' on' : ''}" href="#/${k}">${ico(k)}<span>${SHORT[k] || label}</span></a>`).join('') + `<a class="nav-i${route === 'settings' ? ' on' : ''}" href="#/settings">${ico('settings')}<span>More</span></a>`;
}
function render() {
  readHash(); document.documentElement.dataset.theme = S.settings.theme;
  renderNav();
  const main = $('#main'); main.className = 'main' + (route === 'map' ? ' full' : '');
  if (window.__mapCleanup) { window.__mapCleanup(); window.__mapCleanup = null; }
  try { views[route](main, routeArg); } catch (e) { console.error(e); main.innerHTML = `<div class="pad"><h1>Something went wrong</h1><p class="muted">${esc(e.message)}</p></div>`; }
  if (route !== 'map') main.scrollTop = main.__keep && main.__keepRoute === route ? main.__keep : 0;
  main.__keep = 0;
}
function rerender() { const m = $('#main'); m.__keep = m.scrollTop; m.__keepRoute = route; render(); }

/* ---------- toast / modal / drawer ---------- */
let toastT;
function toast(msg) { let t = $('#toast'); if (!t) { t = document.createElement('div'); t.id = 'toast'; t.setAttribute('role', 'status'); document.body.appendChild(t); } t.textContent = msg; t.hidden = false; clearTimeout(toastT); toastT = setTimeout(() => t.hidden = true, 2600); }
function modal(html, opts = {}) {
  closeModal(); const m = document.createElement('div'); m.className = 'modal'; m.id = 'modal';
  m.innerHTML = `<div class="modal-box${opts.wide ? ' wide' : ''}" role="dialog" aria-modal="true">${html}</div>`;
  m.addEventListener('mousedown', e => { if (e.target === m) closeModal(); });
  document.body.appendChild(m); const f = m.querySelector('input,select,textarea,button'); if (f) f.focus(); return m.firstChild;
}
function closeModal() { const m = $('#modal'); if (m) m.remove(); }
function drawer(html) { closeDrawer(); const d = document.createElement('aside'); d.className = 'drawer'; d.id = 'drawer'; d.innerHTML = `<button class="btn sm ghost x" data-act="close-drawer" aria-label="Close">✕</button>` + html; document.body.appendChild(d); return d; }
function closeDrawer() { const d = $('#drawer'); if (d) d.remove(); }
document.addEventListener('keydown', e => { if (e.key === 'Escape') { if ($('#modal')) closeModal(); else closeDrawer(); } });
function confirmBox(msg, yesLabel, onYes) {
  const b = modal(`<h2>Are you sure?</h2><p>${msg}</p><div class="mf"><button class="btn" data-x>Cancel</button><button class="btn danger" data-y>${esc(yesLabel)}</button></div>`);
  b.querySelector('[data-x]').onclick = closeModal; b.querySelector('[data-y]').onclick = () => { closeModal(); onYes(); };
}

/* ---------- quick log ---------- */
const QUICK = [['call', 'conv', 'Called · talked'], ['call', 'noans', 'Called · no answer'], ['call', 'vm', 'Left voicemail'], ['text', 'sent', 'Texted'], ['email', 'sent', 'Emailed'], ['doorknock', 'conv', 'Door knock · talked'], ['doorknock', 'noans', 'Door knock · no one home'], ['popby', 'sent', 'Pop-by'], ['mailer', 'sent', 'Mailed'], ['social', 'sent', 'Social touch'], ['meeting', 'appt', 'Appointment set']];
const QUICK_C = [['call', 'conv', 'Called · talked'], ['call', 'vm', 'Left voicemail'], ['call', 'noans', 'No answer'], ['text', 'sent', 'Texted'], ['video', 'sent', 'Sent a personal video'], ['handnote', 'sent', 'Mailed a handwritten note'], ['popby', 'sent', 'Pop-by'], ['social', 'sent', 'Engaged on social'], ['meeting', 'conv', 'Coffee or face-to-face'], ['referral', '', 'They sent me a referral'], ['review', '', 'They left a review']];
function logButtons(type, id) {
  const list = type === 'contact' ? QUICK_C : QUICK.filter(q => !['popby', 'social'].includes(q[0]));
  return `<div class="logbtns">${list.map(q => `<button class="btn sm" data-act="quicklog" data-type="${type}" data-id="${id}" data-kind="${q[0]}" data-out="${q[1]}">${q[2]}</button>`).join('')}</div>
  <div class="inline" style="margin-top:8px"><input class="grow" id="lognote" placeholder="Add a note (optional), then pick what happened"><button class="btn sm" data-act="quicklog" data-type="${type}" data-id="${id}" data-kind="note" data-out="">Save note</button></div>`;
}
function doQuickLog(el) {
  const { type, id, kind, out } = el.dataset; const note = ($('#lognote') || {}).value || '';
  if (kind === 'note' && !note.trim()) { toast('Type a note first'); return; }
  if (kind === 'referral' || kind === 'review') { logAct(type, id, kind, '', note.trim()); toast(ACT_KINDS[kind] + ': logged. Thank them!'); reopenDetail(); rerender(); return; }
  logAct(type, id, kind, out, note.trim());
  toast((kind === 'note' ? 'Note saved' : 'Logged: ' + (ACT_KINDS[kind] || kind) + (out ? ' · ' + (OUTCOMES[out] || out) : '')));
  if (out === 'appt' && type === 'contact') { const c = target(type, id); offerDeal(c); }
  reopenDetail(); rerender();
}
function offerDeal(c) {
  const b = modal(`<h2>Appointment set with ${esc(fullName(c))}</h2><p>Add it to your pipeline?</p><div class="mf"><button class="btn" data-x>Not now</button><button class="btn" data-t="buyer">Buyer consult</button><button class="btn pri" data-t="listing">Listing appointment</button></div>`);
  b.querySelector('[data-x]').onclick = closeModal;
  $$('[data-t]', b).forEach(x => x.onclick = () => { const t = x.dataset.t; S.deals.push({ id: uid(), type: t, name: fullName(c), stage: STAGES[t][0], price: S.settings.soi.price, commPct: S.settings.soi.commPct, srcType: 'contact', srcId: c.id, source: leadSource(c, 'contact') || 'SOI', created: today(), updated: today(), closeDate: '' }); save(); closeModal(); toast('Added to pipeline'); rerender(); });
}
function timeline(type, id) {
  const filed = type === 'contact' && typeof filedFor === 'function' ? filedFor(id) : [];
  if (type === 'contact' && typeof filedPull === 'function') setTimeout(filedPull, 0);
  const list = S.acts.filter(a => a.type === type && a.tid === id).slice(0, 40);
  if (!list.length && !filed.length) return '<p class="muted small">No activity yet.</p>';
  const rows = list.map(a => ({ at: a.at, html: `<li><time>${niceDate(a.at)}</time><div>${sico(a.kind)} <b>${esc(ACT_KINDS[a.kind] || a.kind)}</b>${a.outcome ? ' · ' + esc(OUTCOMES[a.outcome] || a.outcome) : ''}${a.note ? `<div class="muted">${esc(a.note)}</div>` : ''}</div></li>` })).concat(filed.map(r => ({ at: filedDay(r), html: filedRow(r) })));
  if (filed.length) rows.sort((x, y) => String(y.at).localeCompare(String(x.at)));
  return `<ul class="timeline">${rows.map(x => x.html).join('')}</ul>`;
}
function planPicker(type, id) {
  const plans = S.plans.filter(p => p.audience === (type === 'contact' ? 'contact' : 'expired') || p.audience === 'any');
  const active = S.enroll.filter(e => e.tid === id && e.status === 'active');
  return `${active.map(en => { const p = byId('plans', en.planId); if (!p) return ''; const st = p.steps[en.next || 0]; return `<div class="inline small" style="margin-bottom:6px">${sico(st ? st.kind : 'task')}<span class="grow"><b>${esc(p.name)}</b><br><span class="muted">Next: ${st ? esc(st.title) + ' · ' + niceDate(addDays(en.start, st.day)) : 'done'}</span></span><button class="btn sm ghost" data-act="unenroll" data-id="${en.id}">Stop</button></div>`; }).join('')}
  <div class="inline"><select id="planpick" class="grow"><option value="">Start an outreach plan…</option>${plans.map(p => `<option value="${p.id}">${esc(p.name)}</option>`).join('')}</select><button class="btn sm" data-act="enroll-one" data-type="${type}" data-id="${id}">Start</button></div>`;
}

/* ---------- detail drawers ---------- */
let detailOpen = null;
function reopenDetail() { if (detailOpen && $('#drawer')) (detailOpen.type === 'contact' ? openContact : openExpired)(detailOpen.id); }
function openContact(id) {
  const c = byId('contacts', id); if (!c) return; detailOpen = { type: 'contact', id };
  const nb = nextBirthday(c.birthday); const od = overdueDays(c); const tY = touchesThisYear(c); const goal = S.settings.touchGoal;
  const lt = lastTouches().get(c.id) || {};
  const tierSel = `<select data-field="tier" data-id="${c.id}" data-list="contacts" aria-label="Connection tier"><option value="">No tier</option>${TIERS.map(t => `<option${c.tier === t ? ' selected' : ''}>${t}</option>`).join('')}</select>`;
  const rh = rhythmFor(c);
  drawer(`<div class="eyebrow">In your sphere</div><h2 style="margin:0 0 4px">${esc(fullName(c))}</h2>
  <div class="inline small" style="margin-bottom:10px">${tierSel}${leadSource(c, 'contact') ? `<span class="tag" title="Lead source">Source: ${esc(leadSource(c, 'contact'))}</span>` : ''}${lifeList(c).length ? `<span class="tag acc">${esc(LIFE_EVENTS[lifeList(c)[0].kind] ? LIFE_EVENTS[lifeList(c)[0].kind].label : 'Life event')}</span>` : ''}${c.pastClient ? '<span class="tag good">Past client</span>' : ''}${isPartner(c) ? '<span class="tag acc">Partner</span>' : ''}${isRecruit(c) ? '<span class="tag acc">Agent recruit</span>' : ''}${c.dnc ? '<span class="tag crit">Do not contact</span>' : ''}${c.paused ? '<span class="tag warn">Paused</span>' : ''}${isHS(c) ? '<span class="tag">High school</span>' : ''}${isQuiet(c) ? `<span class="tag warn">Gone quiet on ${quietWords(quietList(c))}</span>` : ''}${allPhones(c).length > 1 ? `<span class="tag">${allPhones(c).length} phone numbers</span>` : ''}</div>
  <div class="inline" style="margin-bottom:12px">${okPhones('contact', c).length ? `<a class="btn pri sm" href="${telHref(okPhones('contact', c)[0])}" data-act="open-log" data-type="contact" data-id="${c.id}" data-kind="call">Call</a><a class="btn sm" href="${smsHref(okPhones('contact', c)[0])}" data-act="open-log" data-type="contact" data-id="${c.id}" data-kind="text">Text</a>` : ''}${heldPhones('contact', c)}${c.email ? `<a class="btn sm" href="mailto:${esc(c.email)}">Email</a>` : ''}${c.fb ? `<a class="btn sm" href="${esc(c.fb)}" target="_blank" rel="noopener">Facebook</a>` : ''}${c.ig ? `<a class="btn sm" href="${esc(c.ig)}" target="_blank" rel="noopener">Instagram</a>` : ''}</div>
  ${c.paused ? `<div class="callout warn" style="margin-bottom:12px"><b>Check-ins paused</b> since ${niceDate(c.paused.since)}${c.paused.reason ? ': ' + esc(c.paused.reason) : ''}<div class="small muted">No calls, videos, pop-bys or plan steps come due for them. They come back automatically when they save a home, search or ask for something in Lofty, book an appointment, change stage, or you log a conversation.</div><div class="inline" style="margin-top:8px"><button class="btn sm pri" data-act="resume-contact" data-id="${c.id}">Resume check-ins</button></div></div>` : ''}
  ${typeof quietCardHtml === 'function' ? quietCardHtml(c, 'contact') : ''}${typeof dupeCardHtml === 'function' ? dupeCardHtml(c) : ''}${typeof contactExpHtml === 'function' ? contactExpHtml(c) : ''}
  ${typeof enrichCardHtml === 'function' ? enrichCardHtml(c) : ''}
  ${c.handoff ? `<div class="callout${c.handoff === 'pending' ? '' : ' good'}" style="margin-bottom:12px"><b>${(c.paths || [c.path]).map(p => PATHS[p]).join(' + ')}, ${esc(TIMELINES[c.timeline] || '')}</b><div class="small muted">${c.handoff === 'pending' ? 'Waiting to go to Lofty. ' + esc(NEXT_MOVE[c.timeline] || '') + '.' : c.handoff === 'sent' ? (() => { const st = handoffState(c); return `In Lofty since ${niceDate(c.handoffSent)}${handoffPlans(c).length ? ' on ' + handoffPlans(c).map(esc).join(' + ') : ''}. <b class="${st.ok ? 'good-t' : 'crit-t'}">${esc(st.why)}.</b>${c.loftyTaskId ? ` Follow-up task ${c.handoffTaskDone ? 'done' : 'due ' + niceDate(c.handoffDue)}.` : ''}`; })() : 'In Lofty since ' + niceDate(c.handoffDone || c.handoffAt) + '. Lofty runs the sales follow-up; keep your relationship touches going here.'}</div><div class="inline" style="margin-top:6px">${loftyTags(c).map(x => `<span class="tag">${esc(x)}</span>`).join('')}</div><div class="inline" style="margin-top:8px"><button class="btn sm" data-act="copy-tags" data-id="${c.id}">Copy Lofty tags</button>${c.handoff === 'pending' ? (relayOn() ? `<button class="btn sm pri" data-act="send-lofty" data-id="${c.id}">Send to Lofty</button><button class="btn sm ghost" data-act="handoff-done" data-id="${c.id}">I did it in Lofty</button>` : `<button class="btn sm pri" data-act="handoff-done" data-id="${c.id}">Done in Lofty</button>`) : ''}${c.handoff === 'sent' ? `<button class="btn sm ghost" data-act="ho-close" data-id="${c.id}">Done watching</button>` : ''}<button class="btn sm ghost" data-act="hand-raise" data-id="${c.id}">Update</button></div></div>` : `<button class="btn" style="width:100%;margin-bottom:12px" data-act="hand-raise" data-id="${c.id}">They raised a hand: buying, selling or investing</button>`}
  ${c.tier ? `<h3>Relationship rhythm</h3><ul class="rhythm">${Object.entries(rh).map(([b, iv]) => { const due = bucketDue(c, b); const n = daysBetween(due, today()); return `<li><span>${BUCKETS[b].label}</span><small>${RH_WORDS(iv)[0].toUpperCase() + RH_WORDS(iv).slice(1)} · last ${ago(lt[b])}</small><b class="${n > 0 ? (n > 14 ? 'crit-t' : 'warn-t') : 'good-t'}">${n > 0 ? n + 'd past due' : n === 0 ? 'due today' : 'next ' + niceDate(due)}</b></li>`; }).join('')}</ul>
  <div class="small" style="margin-top:8px"><b>${tY.total}</b> touches in the last 12 months <span class="muted">(${tY.mine} logged here${tY.lofty ? ', ' + tY.lofty + ' reported by Lofty' : ''})</span></div><div class="progress${tY.total >= goal ? '' : ' acc'}" style="margin-top:4px"><i style="width:${clamp(tY.total / goal * 100, 0, 100)}%"></i></div>` : '<div class="callout warn" style="margin-bottom:8px"><b>No tier yet.</b> <span class="small muted">Give them a tier to start a touch rhythm.</span></div>'}
  ${(() => { const sc = sphereScore(c); return sc.score ? `<div class="small" style="margin:8px 0"><span class="score ${scoreCls(sc.score)}" title="How likely they are to buy, sell or refer next">${sc.score}</span> Move score: ${esc(sc.why.join(' · '))}</div>` : ''; })()}
  ${['1st', '2nd'].includes(c.tier) ? `<h3>Talking points</h3><div class="script">${callScript(c)}</div>` : ''}
  ${c.sierraId ? `<div class="small muted" style="margin:8px 0">In Sierra: <b>${esc(c.sierraStatus || 'status unknown')}</b>${c.sierraAgent ? ' · assigned to ' + esc(c.sierraAgent) : ''}${c.sierraSeen ? ' · as of ' + niceDate(c.sierraSeen) : ''}</div>` : ''}
  ${c.loftyNote && c.loftyNote.text ? `<h3>Latest note in Lofty</h3><div class="script">${esc(c.loftyNote.text)}<div class="small muted" style="margin-top:6px">${c.loftyNote.at ? niceDate(c.loftyNote.at) : ''}${c.loftyNote.by ? ' · ' + esc(c.loftyNote.by) : ''}</div></div>` : ''}
  <h3>Log a touch</h3>${logButtons('contact', c.id)}${quietButtonsHtml(c, 'contact')}
  <h3>Touch plan</h3>${planPicker('contact', c.id)}
  ${lifeCardHtml(c, 'contact')}${sourceList()}
  ${lenderBlockHtml(c)}
  ${buyerBlockHtml(c, 'contact')}${assignHtml(c, 'contact')}
  <h3>Details</h3>
  <div class="grid2">${[['first', 'First name'], ['last', 'Last name'], ['email', 'Email'], ['address', 'Address', 1], ['birthday', 'Birthday (MM/DD or full date)'], ['purchaseDate', 'Bought their home (date)'], ['segment', 'Segment'], ['source', 'Lead source'], ['tags', 'Tags', 1], ['fb', 'Facebook link', 1], ['ig', 'Instagram link', 1]].map(([k, l, w]) => `<label class="f${w ? ' wide' : ''}"><span>${l}${k === 'address' && c.addrSrc && c.address ? ` <em class="muted">· from ${esc(c.addrSrc.src)}, ${esc(niceDate(c.addrSrc.at))}</em>` : ''}</span><input data-field="${k}" data-id="${c.id}" data-list="contacts"${k === 'source' ? ' list="leadsrcs" placeholder="Where they came from"' : ''} value="${esc(k === 'birthday' ? fmtBday(c.birthday) : k === 'purchaseDate' ? fmtBday(c.purchaseDate) : c[k])}"></label>`).join('')}
  ${phoneEditorHtml(c)}
  <label class="f"><span>Owns or rents</span><select data-field="homeowner" data-id="${c.id}" data-list="contacts"><option value="">Unknown</option><option value="1"${c.homeowner === true ? ' selected' : ''}>Owns</option><option value="0"${c.homeowner === false ? ' selected' : ''}>Rents</option></select></label>
  <label class="f"><span>Past client: closed on</span><input data-field="closeDate" data-id="${c.id}" data-list="contacts" value="${esc(fmtBday(c.closeDate))}" placeholder="MM/DD/YYYY"></label>
  <label class="f"><span>Referral fee period ends</span><input data-field="tailEnd" data-id="${c.id}" data-list="contacts" value="${esc(fmtBday(c.tailEnd))}" placeholder="MM/DD/YYYY"></label>
  <label class="f wide"><span>Notes</span><textarea rows="3" data-field="notes" data-id="${c.id}" data-list="contacts">${esc(c.notes)}</textarea></label></div>
  <div class="inline"><button class="btn sm" data-act="flag-engaged" data-id="${c.id}">${c.engaged && daysBetween(c.engaged, today()) < 8 ? 'Clear "engaged in Lofty"' : 'Opened or clicked in Lofty this week'}</button>${c.paused ? '' : `<button class="btn sm" data-act="pause-contact" data-id="${c.id}">Pause check-ins</button>`}<button class="btn sm" data-act="mark-partner" data-id="${c.id}" title="${isPartner(c) ? 'Put them back in your sphere' : 'Stop sphere touches and their touch plan, and track them as a referral partner'}">${isPartner(c) ? 'Back to my sphere' : 'Mark as referral partner'}</button><button class="btn sm" data-act="toggle-dnc" data-id="${c.id}">${c.dnc ? 'Allow contact again' : 'Mark do not contact'}</button><button class="btn sm" data-act="toggle-hs" data-id="${c.id}" title="High school acquaintance, for a reunion list">${isHS(c) ? 'Remove High school tag' : 'Tag High school'}</button><button class="btn sm" data-act="merge-contact" data-id="${c.id}" title="Fold a duplicate record into this person">Merge with…</button><button class="btn sm ghost dangerl" data-act="del-contact" data-id="${c.id}">Delete contact</button></div>
  <h3>History</h3>${timeline('contact', c.id)}`);
}
function handRaiseForm(id) {
  const c = byId('contacts', id); const cur = c.paths || (c.path ? [c.path] : []);
  const b = modal(`<h2>${esc(fullName(c))} raised a hand</h2><p class="muted">What did they say? Porchside works out the Lofty path, stage and timeline tags from your routing table, and Lofty takes the sales follow-up from there.</p>
  <form id="hrf"><h3>They're thinking about</h3><div class="inline">${Object.entries(PATHS).map(([k, v]) => `<label class="chip-check"><input type="checkbox" name="path" value="${k}"${cur.includes(k) ? ' checked' : ''}> ${v === 'Seller' ? 'Selling' : v === 'Buyer' ? 'Buying' : 'Investing'}</label>`).join('')}</div>
  <h3>Rough timing</h3><div class="inline">${Object.entries(TIMELINES).map(([k, v]) => `<label class="chip-check"><input type="radio" name="timeline" value="${k}"${(c.timeline || '12+') === k ? ' checked' : ''}> ${v}</label>`).join('')}</div>
  <div id="hrunits" hidden><label class="f" style="margin-top:10px"><span>Rental units they own today</span><input name="units" type="number" min="0" value="${c.units || 0}"></label></div>
  <label class="f" style="margin-top:10px"><span>What they said</span><input name="note" placeholder="e.g. Kids moving out, thinking about downsizing in spring"></label>
  <label class="check small"><input type="checkbox" name="deal"> Add to my pipeline too</label>
  <div class="callout" id="hrprev" style="margin-top:12px"></div>
  <div class="mf"><button type="button" class="btn" data-x>Cancel</button><button class="btn pri">Save hand-raise</button></div></form>`);
  b.querySelector('[data-x]').onclick = closeModal;
  const f = $('#hrf');
  const upd = () => { const fd = new FormData(f); const paths = fd.getAll('path'); const tl = fd.get('timeline'); $('#hrunits').hidden = !paths.includes('investor');
    $('#hrprev').innerHTML = paths.length ? `<b>${esc(NEXT_MOVE[tl])}.</b><div class="small" style="margin-top:4px">${paths.map(p => { const r = routeFor(p, tl, fd.get('units')); return `${PATHS[p]}: Lofty plan <b>${esc(r[1])}</b>`; }).join('<br>')}</div><div class="inline" style="margin-top:6px">${[...paths.map(p => 'Path-' + PATHS[p]), ...paths.map(p => routeFor(p, tl, fd.get('units'))[0]), 'Timeline-' + tl].map(x => `<span class="tag">${esc(x)}</span>`).join('')}</div>` : '<span class="muted small">Pick at least one.</span>'; };
  f.oninput = upd; upd();
  f.onsubmit = e => { e.preventDefault(); const fd = new FormData(f); const paths = fd.getAll('path'); if (!paths.length) { toast('Pick selling, buying or investing'); return; }
    handRaise(c, paths, fd.get('timeline'), fd.get('units'), String(fd.get('note') || '').trim());
    if (fd.get('deal')) paths.filter(p => p !== 'investor').forEach(p => { const t = p === 'seller' ? 'listing' : 'buyer'; S.deals.push({ id: uid(), type: t, name: fullName(c), stage: STAGES[t][0], price: S.settings.soi.price, commPct: S.settings.soi.commPct, srcType: 'contact', srcId: c.id, source: leadSource(c, 'contact') || 'SOI', created: today(), updated: today(), closeDate: '' }); });
    save(); closeModal(); toast('Hand-raise saved. It\'s waiting on Today to go to Lofty.'); reopenDetail(); rerender(); };
}
const fmtBday = b => { if (!b) return ''; const m = b.match(/^(\d{4}|-)-?(\d{2})-(\d{2})$/) || b.match(/^--(\d{2})-(\d{2})$/); if (!m) return b; return b.startsWith('--') ? b.slice(2).replace('-', '/') : b.slice(5, 7) + '/' + b.slice(8, 10) + '/' + b.slice(0, 4); };
function openExpired(id) {
  const e = byId('expireds', id); if (!e) return; detailOpen = { type: 'expired', id };
  const sc = expScore(e); const en = S.enroll.find(x => x.tid === e.id && x.status === 'active'); const p = en && byId('plans', en.planId); const st = p && p.steps[en.next || 0];
  const daysOff = e.expDate ? daysBetween(e.expDate, today()) : null;
  drawer(`<div class="eyebrow">Expired listing</div><h2 style="margin:0 0 2px">${esc(e.address || '(no address)')}</h2><p class="muted" style="margin-bottom:8px">${esc([e.city, e.zip].filter(Boolean).join(', '))}${e.mls ? ' · MLS ' + esc(e.mls) : ''}</p>
  <div class="inline" style="margin-bottom:10px"><span class="score ${scoreCls(sc)}" title="Lead score">${sc}</span><select data-field="status" data-id="${e.id}" data-list="expireds" aria-label="Status">${Object.entries(EXP_STATUS).map(([k, v]) => `<option value="${k}"${e.status === k ? ' selected' : ''}>${v}</option>`).join('')}</select>${isHS(e) ? '<span class="tag">High school</span>' : ''}${isQuiet(e) ? `<span class="tag warn">Gone quiet on ${quietWords(quietList(e))}</span>` : ''}<span class="tag" title="Lead source">Source: ${esc(leadSource(e, 'expired'))}</span>${allPhones(e).length > 1 ? `<span class="tag">${allPhones(e).length} phone numbers</span>` : ''}<span class="small muted">${daysOff == null ? '' : daysOff <= 0 ? 'Expired today' : 'Expired ' + daysOff + ' day' + (daysOff === 1 ? '' : 's') + ' ago'} · ${e.attempts || 0} attempts</span></div>
  <div class="inline" style="margin-bottom:12px">${e.phone ? `${okPhones('expired', e).map((p, i) => `<a class="btn${i ? '' : ' pri'} sm" href="${telHref(p)}" data-act="open-log" data-type="expired" data-id="${e.id}" data-kind="call">Call ${esc(p)}</a>`).join('')}${okPhones('expired', e).length ? `<a class="btn sm" href="${smsHref(okPhones('expired', e)[0], st && st.kind === 'text' ? mergeText(st.body, 'expired', e.id) : '')}" data-act="open-log" data-type="expired" data-id="${e.id}" data-kind="text">Text</a>` : ''}${heldPhones('expired', e)}` : '<span class="small warn-t">No phone yet: skip trace it or door knock</span>'}${e.email ? `<a class="btn sm" href="mailto:${esc(e.email)}">Email</a>` : ''}<a class="btn sm" target="_blank" rel="noopener" href="https://www.google.com/maps/search/?api=1&query=${encodeURIComponent([e.address, e.city, 'MI', e.zip].filter(Boolean).join(' '))}">Map</a></div>
  <dl class="kv" style="margin-bottom:12px"><dt>Owner</dt><dd>${esc(e.owner || '—')}</dd><dt>Was listed at</dt><dd>${e.price ? fmt$(e.price) : '—'}</dd><dt>Days on market</dt><dd>${e.dom || '—'}</dd><dt>Home</dt><dd>${[e.beds && e.beds + ' bd', e.baths && e.baths + ' ba', e.sqft && (+e.sqft).toLocaleString() + ' sqft'].filter(Boolean).join(' · ') || '—'}</dd><dt>Listed with</dt><dd>${esc(e.listAgent || '—')}</dd></dl>
  ${hrExpHtml(e)}${quietCardHtml(e, 'expired')}${expCardHtml(e)}
  ${st ? `<h3>Next step: ${esc(st.title)}</h3><div class="script">${esc(mergeText(st.body, 'expired', e.id))}</div><div class="inline" style="margin-top:6px"><button class="btn sm pri" data-act="step-done" data-id="${en.id}">Mark step done</button><span class="small muted">${esc(p.name)} · step ${(en.next || 0) + 1} of ${p.steps.length}</span></div>` : ''}
  <h3>Log a touch</h3>${logButtons('expired', e.id)}${quietButtonsHtml(e, 'expired')}
  <h3>Outreach plan</h3>${planPicker('expired', e.id)}
  ${lifeCardHtml(e, 'expired')}${sourceList()}
  ${buyerBlockHtml(e, 'expired')}${assignHtml(e, 'expired')}
  <h3>Details</h3><div class="grid2">${phoneEditorHtml(e, 'expireds')}${[['owner', 'Owner', 1], ['leadSrc', 'Lead source'], ['email', 'Email', 1], ['address', 'Address', 1], ['city', 'City'], ['zip', 'ZIP'], ['price', 'List price'], ['dom', 'Days on market'], ['expDate', 'Expired on (YYYY-MM-DD)'], ['listAgent', 'Listing brokerage']].map(([k, l, w]) => `<label class="f${w ? ' wide' : ''}"><span>${l}</span><input data-field="${k}" data-id="${e.id}" data-list="expireds"${k === 'leadSrc' ? ' list="leadsrcs"' : ''} value="${esc(k === 'leadSrc' ? leadSource(e, 'expired') : e[k])}"></label>`).join('')}
  <label class="f wide"><span>Notes</span><textarea rows="3" data-field="notes" data-id="${e.id}" data-list="expireds">${esc(e.notes)}</textarea></label></div>
  <div class="inline"><button class="btn sm" data-act="exp-to-deal" data-id="${e.id}">Add listing appointment to pipeline</button><button class="btn sm" data-act="exp-toggle-hs" data-id="${e.id}" title="Owner is a high school acquaintance, for a reunion list">${isHS(e) ? 'Remove High school tag' : 'Tag High school'}</button><button class="btn sm" data-act="exp-merge-pick" data-id="${e.id}" title="Fold a duplicate listing into this one">Merge with…</button><button class="btn sm ghost" data-act="del-expired" data-id="${e.id}">Delete</button></div>
  <h3>History</h3>${timeline('expired', e.id)}`);
}
function openLogModal(type, id, kind) {
  const name = targetName(type, id);
  const outs = kind === 'call' || kind === 'doorknock' ? ['conv', 'noans', 'vm', 'appt', 'bad', 'dnc'] : ['sent', 'conv', 'appt'];
  const b = modal(`<h2>${esc(ACT_KINDS[kind])}: ${esc(name)}</h2><p class="muted">How did it go?</p><div class="logbtns" style="margin:10px 0">${outs.map(o => `<button class="btn${o === 'appt' ? ' pri' : ''}" data-o="${o}">${OUTCOMES[o]}</button>`).join('')}</div><label class="f"><span>Note</span><input id="mlnote" placeholder="Optional"></label><div class="mf"><button class="btn ghost" data-x>Skip</button></div>`);
  b.querySelector('[data-x]').onclick = closeModal;
  $$('[data-o]', b).forEach(x => x.onclick = () => { logAct(type, id, kind, x.dataset.o, $('#mlnote').value.trim()); closeModal(); toast('Logged'); if (x.dataset.o === 'appt' && type === 'contact') offerDeal(target(type, id)); reopenDetail(); rerender(); });
}

/* ---------- field editing (drawers, tables) ---------- */
document.addEventListener('change', e => {
  const el = e.target.closest('[data-field]'); if (!el || !el.dataset.list) return;
  const item = byId(el.dataset.list, el.dataset.id); if (!item) return;
  let v = el.value; const f = el.dataset.field;
  if (['birthday', 'expDate', 'purchaseDate', 'closeDate', 'tailEnd'].includes(f)) v = normDate(v);
  if (f === 'lofty') v = v !== '0';
  if (f === 'closeDate' && v) item.pastClient = true; if (f === 'phone' || f === 'phone2') v = normPhone(v);
  if (f === 'phone' && splitPhones(el.value).length > 1) { setPhones(item, [...splitPhones(el.value), ...allPhones(item).slice(1)]); save(); toast('Saved'); reopenDetail(); return; }
  if (['price', 'dom', 'commPct', 'fee'].includes(f)) v = +String(v).replace(/[^\d.]/g, '') || 0;
  if (f === 'homeowner') v = v === '' ? null : v === '1';
  if (f === 'address' && item.address !== v) { item.lat = null; item.lng = null; delete item.addrSrc; }
  item[f] = v; if (el.dataset.list === 'deals') item.updated = today(); save(); toast('Saved');
  if (f === 'tier' || f === 'lofty') bumpRhythm();
  if (['tier', 'status', 'stage', 'lofty', 'closeDate', 'tailEnd'].includes(f)) { rerender(); reopenDetail(); }
});

/* ---------- Today ---------- */
const BLOCK_LIMIT = { call: 12, video: 8, social: 20, popby: 8, f2f: 6 }; /* social: about 20 people a day; the rest wait for later days */
function dueBucket(b) {
  const t = today();
  return activeSOI().filter(c => { const d = bucketDue(c, b); return d && d <= t; })
    .sort((a, b2) => (b === 'video' ? (b2.engaged || '').localeCompare(a.engaged || '') : 0) || TIERS.indexOf(a.tier) - TIERS.indexOf(b2.tier) || bucketDue(a, b).localeCompare(bucketDue(b2, b)));
}
function todayItems() {
  const t = today();
  const steps = dueSteps();
  const inPlan = new Set(steps.map(s => s.en.tid));
  const freshExp = S.expireds.filter(e => e.status === 'new' && !inPlan.has(e.id)).sort((a, b) => expScore(b) - expScore(a));
  const block = {}; for (const b of Object.keys(BUCKETS)) block[b] = dueBucket(b);
  const handoffs = S.contacts.filter(c => c.handoff === 'pending');
  const bdays = S.contacts.filter(c => { const n = nextBirthday(c.birthday); return n && daysBetween(t, n) <= 7 && !c.dnc && !c.paused; }).sort((a, b) => nextBirthday(a.birthday).localeCompare(nextBirthday(b.birthday)));
  const annivs = S.contacts.filter(c => { const n = nextAnniversary(c.closeDate || c.purchaseDate); return n && daysBetween(t, n) <= 7 && !c.dnc && !c.paused; });
  const lifeRows = typeof lifeDateRows === 'function' ? lifeDateRows() : [];
  const tails = S.contacts.filter(c => c.tailEnd && daysBetween(t, c.tailEnd) <= 7 && c.tier !== '1st');
  const stalled = S.deals.filter(d => !isClosed(d) && d.stage !== 'Lost' && daysBetween(d.updated || d.created, t) >= 10);
  const blockCount = Object.entries(block).reduce((a, [b, l]) => a + (b === 'call' ? 0 : Math.min(l.length, BLOCK_LIMIT[b])), 0);
  /* Calls live in one place, the call list, so they aren't repeated under plan steps or the relationship block */
  const inbound = clInbound(), otherSteps = steps.filter(s => { if (s.step.kind !== 'call') return true; const x = target(s.en.type, s.en.tid); return !(clOpen(s.en.type, x) && clPhone(s.en.type, x, inbound)); });
  const calls = Math.min(callList().length, CL_GOAL);
  return { steps: otherSteps, calls, freshExp, block, handoffs, bdays, annivs, tails, stalled, lifeRows, total: calls + handoffs.length + otherSteps.length + freshExp.length + blockCount + bdays.length + annivs.length + tails.length + stalled.length + lifeRows.length };
}
function actionBtns(type, id, phone, kind = 'call') {
  return `${phone ? `<a class="btn sm${kind === 'call' ? ' pri' : ''}" href="${telHref(phone)}" data-act="open-log" data-type="${type}" data-id="${id}" data-kind="call">Call</a><a class="btn sm" href="${smsHref(phone)}" data-act="open-log" data-type="${type}" data-id="${id}" data-kind="text">Text</a>` : ''}<button class="btn sm" data-act="open-${type}" data-id="${id}">Open</button>`;
}
/* Talking points come from what you know about the person, never from a planned campaign */
function callScript(c) {
  const t = today(), pts = [];
  const nb = nextBirthday(c.birthday); if (nb && daysBetween(t, nb) <= 30) pts.push(`Their birthday is ${daysBetween(t, nb) === 0 ? 'today' : niceDate(nb)}.`);
  const na = nextAnniversary(c.purchaseDate); if (na && daysBetween(t, na) <= 45) pts.push(`${(yearsOwned(c) || 0) + 1} years in their home on ${niceDate(na)}: offer a home value update.`);
  else if (c.homeowner === true && (yearsOwned(c) || 0) >= 5) pts.push(`They've owned for ${yearsOwned(c)} years. Ask whether the house still fits how they live.`);
  if (c.pastClient) pts.push('Past client: ask how the house is treating them, and whether anything needs fixing.');
  if (c.homeowner === false) pts.push('They rent: ask how they feel about the lease and the rent this year.');
  const last = S.acts.find(a => a.type === 'contact' && a.tid === c.id && a.note && !NOT_TOUCH.has(a.kind));
  if (last) pts.push(`Last note (${niceDate(last.at)}): "${last.note.slice(0, 140)}"`);
  if (c.loftyNote && c.loftyNote.text) pts.push(`Latest Lofty note${c.loftyNote.at ? ' (' + niceDate(c.loftyNote.at) + ')' : ''}: "${c.loftyNote.text.slice(0, 160)}"`);
  if (c.notes) pts.push(`From your notes: ${String(c.notes).slice(0, 140)}`);
  if (!pts.length) pts.push("Ask what's new with them and their family. Listen for moves, new jobs, babies, retirements.");
  pts.push('Before you hang up: is there anyone you know thinking about buying or selling?');
  return pts.map(x => '• ' + esc(x)).join('\n');
}
views.today = (main) => {
  const T = todayItems(); const t = today();
  const doneToday = S.acts.filter(a => a.at === t && !NOT_TOUCH.has(a.kind));
  const convToday = doneToday.filter(a => a.outcome === 'conv' || a.outcome === 'appt' || a.outcome === 'attended').length;
  const g = dailyTargets(); const h = sphereHealth();
  const B = T.block;
  const row = (c, sub, extra, sev) => `<li class="row${sev ? ' ' + sev : ''}"><span class="tier ${tierCls(c.tier)}">${c.tier}</span><div class="row-main"><div class="row-t"><button class="namelink" data-act="open-contact" data-id="${c.id}" title="Open ${esc(fullName(c))}'s card">${esc(fullName(c))}</button>${c.engaged && daysBetween(c.engaged, today()) < 8 ? ' <span class="tag acc" title="Opened or clicked a Lofty email this week">Engaged in Lofty</span>' : ''}</div><div class="row-s">${sub}</div></div><div class="row-act">${extra}<button class="btn sm ghost" data-act="pause-contact" data-id="${c.id}" title="Stop check-ins until they show signs of life">Pause</button></div></li>`;
  const late = (c, b) => { const n = daysBetween(bucketDue(c, b), t); return n > 0 ? `<span class="${n > 14 ? 'crit-t' : 'warn-t'}">${n}d past due</span>` : 'due today'; };
  const blockHtml = [
    ['video', 'Personal videos and handwritten notes', B.video.slice(0, BLOCK_LIMIT.video).map(c => row(c, `${late(c, 'video')}${c.engaged && daysBetween(c.engaged, today()) < 8 ? ' · opened your Lofty email this week: send a video while it\'s fresh' : ''}`, `<button class="btn sm" data-act="log-now" data-id="${c.id}" data-kind="video">Sent a video</button><button class="btn sm" data-act="log-now" data-id="${c.id}" data-kind="handnote">Mailed a note</button><button class="btn sm" data-act="open-contact" data-id="${c.id}">Open</button>`)), B.video.length],
    ['social', 'Engage on people\'s posts', B.social.filter(c => !quietOn(c, 'social')).slice(0, BLOCK_LIMIT.social).map(c => row(c, `last engaged ${ago((lastTouches().get(c.id) || {}).social)}`, `${c.fb ? `<a class="btn sm" href="${esc(c.fb)}" target="_blank" rel="noopener">Facebook</a>` : ''}${c.ig ? `<a class="btn sm" href="${esc(c.ig)}" target="_blank" rel="noopener">Instagram</a>` : ''}${!c.fb && !c.ig ? `<a class="btn sm" target="_blank" rel="noopener" href="https://www.facebook.com/search/people/?q=${encodeURIComponent(fullName(c))}">Find on Facebook</a>` : ''}<button class="btn sm pri" data-act="log-now" data-id="${c.id}" data-kind="social">Engaged</button>`)), B.social.length],
    ['popby', 'Pop-bys', B.popby.slice(0, BLOCK_LIMIT.popby).map(c => row(c, `${late(c, 'popby')}${c.address ? ' · ' + esc(c.address.split(',')[0]) : ' · <span class="warn-t">no address</span>'}`, `<button class="btn sm" data-act="log-now" data-id="${c.id}" data-kind="popby">Dropped off</button><button class="btn sm" data-act="open-contact" data-id="${c.id}">Open</button>`)), B.popby.length],
    ['f2f', 'Coffee or face-to-face', B.f2f.slice(0, BLOCK_LIMIT.f2f).map(c => row(c, `${late(c, 'f2f')} · last saw them ${ago((lastTouches().get(c.id) || {}).f2f)}`, `${c.phone ? `<a class="btn sm" href="${smsHref(c.phone, 'Hey ' + c.first + '! Coffee on me sometime in the next couple weeks?')}" data-act="open-log" data-type="contact" data-id="${c.id}" data-kind="text">Text an invite</a>` : ''}<button class="btn sm" data-act="log-now" data-id="${c.id}" data-kind="meeting" data-out="conv">Met up</button>`)), B.f2f.length]
  ].filter(x => x[2].length);
  main.innerHTML = `<div class="pad">
  <div class="head"><div><div class="eyebrow">${new Date().toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' })}</div><h1>${greeting()}</h1><p class="lede">Lofty handles the sales follow-up. This is where you keep relationships warm and notice when someone raises a hand.</p><div class="inline" style="margin-top:14px"><button class="btn" data-act="add-contact">Add a contact</button><button class="btn" data-act="add-expired">Add an expired</button></div></div>
  ${porchLamp(h)}</div>
  <div class="tiles">
    <div class="tile ${convToday >= g.convs ? 'good' : 'acc'}"><b>${convToday}<small style="font-size:1rem;color:var(--muted)"> / ${g.convs}</small></b><span>conversations today</span></div>
    <div class="tile ${doneToday.length >= g.touches ? 'good' : ''}"><b>${doneToday.length}<small style="font-size:1rem;color:var(--muted)"> / ${g.touches}</small></b><span>relationship touches today</span></div>
    <button class="tile ${T.handoffs.length ? 'acc' : ''}" data-act="scroll-to" data-to="handoffs"><b>${T.handoffs.length}</b><span>hand-raises to give Lofty</span></button>
    <button class="tile ${T.freshExp.length ? 'crit' : ''}" data-act="go" data-to="expireds"><b>${T.freshExp.length}</b><span>new expireds to call</span></button>
    <div class="tile"><b>${T.bdays.length + T.annivs.length + T.lifeRows.length}</b><span>birthdays, anniversaries and life events this week</span></div>
  </div>
  ${callListSection()}
  ${cnTodaySection()}
  ${wakesSection()}
  ${loftyTodaySection()}
  ${typeof goalsTodaySection === 'function' ? goalsTodaySection() : ''}
  ${typeof enrichTodaySection === 'function' ? enrichTodaySection() : ''}
  ${typeof quietTodaySection === 'function' ? quietTodaySection() : ''}
  ${typeof growthTodaySection === 'function' ? growthTodaySection() : ''}
  ${T.handoffs.length ? `<h2 id="handoffs">Hand these to Lofty</h2><ul class="rows">${T.handoffs.map(c => `<li class="row sev-3"><span class="tier ${tierCls(c.tier)}">${c.tier || '—'}</span><div class="row-main"><div class="row-t">${esc(fullName(c))} · ${(c.paths || [c.path]).map(p => PATHS[p]).join(' + ')}, ${esc(TIMELINES[c.timeline] || '')}</div><div class="row-s">${esc(NEXT_MOVE[c.timeline] || '')}. Apply in Lofty: ${loftyTags(c).filter(x => /^(Path-|Seller-|Buyer-|Investor-|Timeline-)/.test(x)).map(x => `<span class="tag">${esc(x)}</span>`).join(' ')}</div></div><div class="row-act">${relayOn() ? `<button class="btn sm pri" data-act="send-lofty" data-id="${c.id}">Send to Lofty</button><button class="btn sm ghost" data-act="handoff-done" data-id="${c.id}" title="You already set them up in Lofty by hand">I did it in Lofty</button>` : `<button class="btn sm" data-act="copy-tags" data-id="${c.id}">Copy tags</button><button class="btn sm pri" data-act="handoff-done" data-id="${c.id}">Done in Lofty</button>`}</div></li>`).join('')}</ul>` : ''}
  ${handoffWatchSection()}
  <div class="split" style="margin-top:4px"><div>
  <h2>Your 30-minute relationship block</h2>
  ${blockHtml.length ? blockHtml.map(([b, title, items, n]) => `<h3>${title} <span class="muted small">${b === 'social' ? (n > items.length ? items.length + ' for today · the rest wait for later days' : n + ' for today') : n > items.length ? items.length + ' of ' + n + ' due' : n + ' due'}</span></h3><ul class="rows">${items.join('')}</ul>${b === 'popby' && n ? '<p style="margin-top:6px"><button class="btn sm" data-act="route-popbys">Plan a pop-by route</button></p>' : ''}`).join('') : '<div class="rows"><p class="empty">Every relationship is on rhythm today. Nice work.</p></div>'}
  </div><div>
  ${T.bdays.length || T.annivs.length || T.tails.length || T.lifeRows.length ? `<section class="card" style="margin-top:14px"><h3 style="margin-top:0">Dates this week</h3><ul class="datelist">${T.bdays.map(c => { const n = nextBirthday(c.birthday), d = daysBetween(t, n); return `<li><span class="kind k-bday">Birthday</span><div><button class="linkb" data-act="open-contact" data-id="${c.id}">${esc(fullName(c))}</button><small>${d === 0 ? 'Today' : d === 1 ? 'Tomorrow' : niceDate(n)}</small></div>${c.phone ? `<a class="btn sm" href="${smsHref(c.phone, 'Happy birthday, ' + c.first + '! Hope it\'s a great one.')}" data-act="open-log" data-type="contact" data-id="${c.id}" data-kind="text">Text</a>` : ''}</li>`; }).join('')}
  ${T.annivs.map(c => { const base = c.closeDate || c.purchaseDate; const n = nextAnniversary(base); const yrs = Math.max(1, Math.round(daysBetween(base, n) / 365.25)); const closing = !!c.closeDate; return `<li><span class="kind k-soi">${closing ? 'Closing anniversary' : 'Home anniversary'}</span><div><button class="linkb" data-act="open-contact" data-id="${c.id}">${esc(fullName(c))}</button><small>${niceDate(n)} · ${yrs} year${yrs === 1 ? '' : 's'} since ${closing ? 'you closed with them' : 'they bought'}. Send a note with a quick home value update.</small></div>${allPhones(c)[0] ? `<a class="btn sm" href="${smsHref(allPhones(c)[0], 'Happy home anniversary, ' + c.first + '! Hard to believe it\'s been ' + yrs + ' year' + (yrs === 1 ? '' : 's') + '. Want a quick update on what your home is worth now?')}" data-act="open-log" data-type="contact" data-id="${c.id}" data-kind="text">Text</a>` : `<button class="btn sm" data-act="open-log" data-type="contact" data-id="${c.id}" data-kind="handnote">Log a note sent</button>`}</li>`; }).join('')}
  ${T.lifeRows.join('')}
  ${T.tails.map(c => `<li><span class="kind k-deal">Fee ends</span><div><button class="linkb" data-act="open-contact" data-id="${c.id}">${esc(fullName(c))}</button><small>Referral fee period ends ${niceDate(c.tailEnd)}. Their next deal is fully yours: move them to 1st tier.</small></div><button class="btn sm" data-act="make-first" data-id="${c.id}">Make 1st tier</button></li>`).join('')}</ul></section>` : ''}
  </div></div>
  ${T.freshExp.length ? section('Fresh expireds: call before other agents do', 'k-exp', 'Expired', T.freshExp.slice(0, 8).map(e => {
    const d = e.expDate ? daysBetween(e.expDate, t) : null; const sc = expScore(e);
    return `<li class="row ${d != null && d <= 1 ? 'sev-3' : ''}"><span class="score ${scoreCls(sc)}">${sc}</span><div class="row-main"><div class="row-t">${esc(e.address)} <span class="muted small">${esc(e.city || '')}</span></div><div class="row-s">${esc(e.owner || 'Owner unknown')} · was ${e.price ? fmtK(e.price) : '—'} · ${e.dom || '?'} DOM · ${d == null ? '' : d <= 0 ? 'expired today' : 'expired ' + d + 'd ago'}${e.phone ? '' : ' · <span class="warn-t">no phone</span>'}</div></div><div class="row-act">${actionBtns('expired', e.id, okPhones('expired', e)[0])}<button class="btn sm" data-act="start-blitz" data-id="${e.id}">Start blitz</button></div></li>`;
  }), T.freshExp.length > 8 ? `<a class="linkb" href="#/expireds">All ${T.freshExp.length} new expireds</a>` : '', '') : ''}
  ${T.steps.length ? section('Touch plan steps due', 'k-plan', 'Plan', T.steps.sort((a, b) => b.late - a.late).slice(0, 20).map(({ en, plan, step, late }) => {
    const tg = target(en.type, en.tid);
    return `<li class="row ${late > 2 ? 'sev-2' : ''}">${sico(step.kind)}<div class="row-main"><div class="row-t">${esc(step.title)}</div><div class="row-s"><button class="linkb" data-act="open-${en.type}" data-id="${en.tid}">${esc(targetName(en.type, en.tid))}</button> · ${esc(plan.name)}${late > 0 ? ` · <span class="warn-t">${late}d late</span>` : ''}</div></div><div class="row-act">${tg && okPhones(en.type, tg)[0] && ['call', 'text'].includes(step.kind) ? `<a class="btn sm" href="${step.kind === 'call' ? telHref(okPhones(en.type, tg)[0]) : smsHref(okPhones(en.type, tg)[0], mergeText(step.body, en.type, en.tid))}">${step.kind === 'call' ? 'Call' : 'Text'}</a>` : ''}<button class="btn sm" data-act="show-step" data-id="${en.id}">Script</button><button class="btn sm pri" data-act="step-done" data-id="${en.id}">Done</button></div></li>`;
  }), '', '') : ''}
  ${T.stalled.length ? section('Deals with no update in 10+ days', 'k-deal', 'Deal', T.stalled.map(d => `<li class="row sev-2"><span class="kind k-deal">${DEAL_TYPES[d.type]}</span><div class="row-main"><div class="row-t">${esc(d.name)}</div><div class="row-s">${esc(d.stage)} · last update ${ago(d.updated || d.created)}</div></div><div class="row-act"><button class="btn sm" data-act="edit-deal" data-id="${d.id}">Update</button></div></li>`), '', '') : ''}
  </div>`;
};

function greeting() { const hr = new Date().getHours(); const first = (S.settings.agent || '').trim().split(/\s+/)[0]; return (hr < 12 ? 'Good morning' : hr < 17 ? 'Good afternoon' : 'Good evening') + (first && first !== 'Your' ? ', ' + first : ''); }
/* The porch light: it burns brighter the more of your sphere you've touched on time */
function porchLamp(h) {
  const g = (0.1 + 0.9 * h.pct / 100).toFixed(2);
  return `<a class="lamp" href="#/soi" title="Open your sphere"><svg viewBox="0 0 70 84" aria-hidden="true"><defs><radialGradient id="lg" cx="50%" cy="55%" r="50%"><stop offset="0" stop-color="#F5C35B" stop-opacity=".95"/><stop offset=".45" stop-color="#E9A23B" stop-opacity=".45"/><stop offset="1" stop-color="#E9A23B" stop-opacity="0"/></radialGradient></defs>
  <circle cx="38" cy="47" r="36" fill="url(#lg)" opacity="${g}"/>
  <path d="M4 16v52M4 26h14" stroke="var(--pine)" stroke-width="3" stroke-linecap="round" fill="none"/>
  <path d="M27 24h22l-3-8H30z" fill="var(--pine)"/><path d="M38 10v6" stroke="var(--pine)" stroke-width="2.5" stroke-linecap="round"/>
  <rect x="28" y="24" width="20" height="30" rx="2" fill="#F5C35B" opacity="${(0.25 + 0.75 * h.pct / 100).toFixed(2)}" stroke="var(--pine)" stroke-width="2.5"/>
  <path d="M38 24v30M28 39h20" stroke="var(--pine)" stroke-width="1.5"/><path d="M25 54h26l-2 5H27z" fill="var(--pine)"/><path d="M18 26c4 0 8 2 10 6" stroke="var(--pine)" stroke-width="2.5" fill="none" stroke-linecap="round"/></svg>
  <div><b>${h.pct}%</b><span>of your sphere touched on time (${h.ok} of ${h.n}). Keep the light on.</span></div></a>`;
}
function section(title, kcls, klabel, items, foot, emptyMsg) {
  return `<h2>${title}</h2>${items.length ? `<ul class="rows">${items.join('')}</ul>${foot ? `<p style="margin-top:6px">${foot}</p>` : ''}` : `<div class="rows"><p class="empty">${emptyMsg}</p></div>`}`;
}
