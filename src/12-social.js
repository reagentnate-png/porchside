/* ============================================================
   Social: content calendar and post board.
   Porchside keeps the plan for each post (idea to posted) and links out to the
   tools that do the work: an editor (Descript) and a scheduler (Metricool).
   Porchside never posts or schedules anything itself, and holds no API keys:
   this page is public, so keys would be readable by anyone.
   A sync run outside the page may fill S.social.synced with what the
   scheduler has queued; Porchside only shows it.
   ============================================================ */
const SOC_STAGES = [
  ['idea', 'Idea'], ['scripted', 'Scripted'], ['filmed', 'Filmed'], ['editing', 'Editing'],
  ['review', 'Ready for review'], ['scheduled', 'Scheduled'], ['posted', 'Posted']
];
const SOC_STAGE = Object.fromEntries(SOC_STAGES);
const SOC_PILLARS = { teach: 'Teach', trend: 'Trend video', proof: 'Social proof', keyword: 'Keyword post', other: 'Other' };
const SOC_FORMATS = { reel: 'Reel / short', carousel: 'Carousel', story: 'Story', long: 'Long video', photo: 'Photo post' };
const SOC_NETS = { instagram: 'Instagram', facebook: 'Facebook', tiktok: 'TikTok', youtube: 'YouTube' };
const SOC_DEFAULTS = () => ({ posts: [], goalPerWeek: 7, links: { editor: 'https://web.descript.com/', editorName: 'Descript', scheduler: 'https://app.metricool.com/', schedulerName: 'Metricool' }, synced: null });

ICONS.social = '<rect x="3" y="4" width="18" height="17" rx="2"/><path d="M3 9h18M8 2v4M16 2v4"/><path d="M10 13l5 2.5-5 2.5z"/>';
NAV.splice(NAV.findIndex(n => n[0] === 'goals'), 0, ['social', 'Social']);

function socState() {
  if (!S.social || typeof S.social !== 'object') S.social = SOC_DEFAULTS();
  const d = SOC_DEFAULTS();
  S.social.posts = Array.isArray(S.social.posts) ? S.social.posts : [];
  S.social.links = Object.assign(d.links, S.social.links || {});
  if (!(+S.social.goalPerWeek > 0)) S.social.goalPerWeek = d.goalPerWeek;
  return S.social;
}
const safeUrl = u => /^https:\/\/[^\s"'<>]+$/i.test(String(u || '').trim()) ? String(u).trim() : '';
const weekStart = (s = today()) => { const d = parseD(s); const back = (d.getDay() + 6) % 7; d.setDate(d.getDate() - back); return iso(d); }; /* Monday */
const socWeek = (s = today()) => { const a = weekStart(s); return [a, addDays(a, 6)]; };
const inRange = (d, a, b) => d && d >= a && d <= b;

let socView = 'board';
/* What a sync run wrote for this account (table social_sync, read-only to the app). */
let socRemote = null, socRemoteAt = 0, socRemoteBusy = false;
function socLoadRemote() {
  if (socRemoteBusy || Date.now() - socRemoteAt < 300000) return;
  if (typeof sb === 'undefined' || !sb || typeof me === 'undefined' || !me) return;
  socRemoteBusy = true;
  sb.from('social_sync').select('data, updated_at').eq('user_id', me.id).maybeSingle()
    .then(({ data, error }) => { socRemoteAt = Date.now(); if (!error && data && data.data) { socRemote = Object.assign({ at: data.updated_at }, data.data); if (route === 'social' || route === 'settings') rerender(); } })
    .catch(() => { socRemoteAt = Date.now(); })
    .finally(() => { socRemoteBusy = false; });
}
const socSynced = so => socRemote || so.synced;
views.social = (main) => {
  const so = socState(); socLoadRemote();
  const [wa, wb] = socWeek();
  const posts = so.posts;
  const thisWeek = posts.filter(p => inRange(p.date, wa, wb));
  const doneWeek = thisWeek.filter(p => ['scheduled', 'posted'].includes(p.stage)).length;
  const next7 = posts.filter(p => p.stage === 'scheduled' && inRange(p.date, today(), addDays(today(), 6))).length;
  const editing = posts.filter(p => p.stage === 'editing').length;
  const review = posts.filter(p => p.stage === 'review').length;
  const L = so.links;
  const ed = safeUrl(L.editor), sc = safeUrl(L.scheduler);
  main.innerHTML = `<div class="pad">
  <div class="head"><div><div class="eyebrow">Social</div><h1>Your content calendar</h1><p class="lede">Plan every post here, from idea to posted. Edit in ${esc(L.editorName || 'your editor')}, schedule in ${esc(L.schedulerName || 'your scheduler')}, and keep the link to each one on the post. Porchside never posts or schedules anything for you.</p>
  <div class="inline" style="margin-top:14px"><button class="btn pri" data-act="soc-add">Add a post</button>${ed ? `<a class="btn" href="${esc(ed)}" target="_blank" rel="noopener">Open ${esc(L.editorName || 'editor')}</a>` : ''}${sc ? `<a class="btn" href="${esc(sc)}" target="_blank" rel="noopener">Open ${esc(L.schedulerName || 'scheduler')}</a>` : ''}<button class="btn ghost" data-act="soc-settings">Social settings</button></div></div>
  <div class="seg">${[['board', 'Board'], ['calendar', 'Calendar']].map(([k, v]) => `<button class="${socView === k ? 'on' : ''}" data-act="soc-view" data-v="${k}">${v}</button>`).join('')}</div></div>
  <div class="tiles" style="margin-bottom:16px">
    <div class="tile ${doneWeek >= so.goalPerWeek ? 'good' : 'acc'}"><b>${doneWeek}<small> / ${so.goalPerWeek}</small></b><span>scheduled or posted this week</span></div>
    <div class="tile"><b>${next7}</b><span>scheduled for the next 7 days</span></div>
    <div class="tile${editing ? ' warn' : ''}"><b>${editing}</b><span>in editing</span></div>
    <div class="tile${review ? ' warn' : ''}"><b>${review}</b><span>ready for your review</span></div>
  </div>
  ${socView === 'calendar' ? socCalendar(so) : socBoard(so)}
  ${socSyncedCard(so)}
  ${socDescriptCard()}
  </div>`;
  if (socView === 'board') socDrag();
};

function socCardHtml(p) {
  const nets = (p.nets || []).map(n => SOC_NETS[n]).filter(Boolean).join(', ');
  const late = p.date && p.date < today() && !['scheduled', 'posted'].includes(p.stage);
  return `<article class="bcard" draggable="true" data-post="${p.id}" data-act="soc-edit" data-id="${p.id}" tabindex="0"><b>${esc(p.title || '(untitled)')}</b><small>${p.date ? `<span class="${late ? 'crit-t' : ''}">${niceDate(p.date)}${p.time ? ' · ' + esc(p.time) : ''}</span>` : 'No date yet'}${nets ? ' · ' + esc(nets) : ''}</small><div class="inline"><span class="tag${p.pillar === 'proof' ? ' acc' : ''}">${esc(SOC_PILLARS[p.pillar] || 'Post')}</span><small>${p.editUrl ? 'Edit link' : ''}${p.editUrl && p.schedUrl ? ' · ' : ''}${p.schedUrl ? 'Schedule link' : ''}</small></div></article>`;
}
function socBoard(so) {
  const recent = addDays(today(), -14);
  return `<div class="board">${SOC_STAGES.map(([k, label]) => {
    let list = so.posts.filter(p => p.stage === k);
    const hidden = k === 'posted' ? list.filter(p => (p.date || p.updated || '') < recent).length : 0;
    if (k === 'posted') list = list.filter(p => (p.date || p.updated || '') >= recent);
    list.sort((a, b) => (a.date || '9999').localeCompare(b.date || '9999'));
    return `<section class="bcol" data-stage="${k}"><h3>${esc(label)} <small>${list.length}</small></h3>${list.map(socCardHtml).join('')}${hidden ? `<p class="small muted">${hidden} older posted ${hidden === 1 ? 'post' : 'posts'} hidden</p>` : ''}</section>`;
  }).join('')}</div>`;
}
function socDrag() {
  let dragId = null;
  $$('.bcard[data-post]').forEach(c => { c.ondragstart = e => { dragId = c.dataset.post; e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', dragId); }; });
  $$('.bcol[data-stage]').forEach(col => {
    col.ondragover = e => { e.preventDefault(); col.classList.add('over'); };
    col.ondragleave = () => col.classList.remove('over');
    col.ondrop = e => { e.preventDefault(); col.classList.remove('over'); const p = socState().posts.find(x => x.id === (dragId || e.dataTransfer.getData('text/plain'))); if (!p || !SOC_STAGE[col.dataset.stage]) return; p.stage = col.dataset.stage; p.updated = today(); save(); toast((p.title || 'Post') + ' → ' + SOC_STAGE[p.stage]); rerender(); };
  });
}
function socCalendar(so) {
  const start = weekStart();
  const days = Array.from({ length: 14 }, (_, i) => addDays(start, i));
  const sy = socSynced(so); const synced = (sy && Array.isArray(sy.scheduled)) ? sy.scheduled : [];
  const undated = so.posts.filter(p => !p.date && p.stage !== 'posted');
  return `<div class="soc-cal">${days.map(d => {
    const list = so.posts.filter(p => p.date === d).sort((a, b) => (a.time || '').localeCompare(b.time || ''));
    const ext = synced.filter(x => String(x.date || '').slice(0, 10) === d);
    const dd = parseD(d);
    return `<div class="soc-day${d === today() ? ' on' : ''}${d < today() ? ' past' : ''}"><div class="soc-dh"><span>${dd.toLocaleDateString(undefined, { weekday: 'short' })}</span><b>${dd.getDate()}</b></div>
    ${list.map(p => `<button class="soc-chip st-${p.stage}" data-act="soc-edit" data-id="${p.id}" title="${esc(SOC_STAGE[p.stage])}">${p.time ? `<small>${esc(p.time)}</small> ` : ''}${esc(p.title || '(untitled)')}</button>`).join('')}
    ${ext.map(x => `<div class="soc-chip st-ext" title="Queued in ${esc(so.links.schedulerName || 'your scheduler')}"><small>${esc(x.time || '')}</small> ${esc(x.text || 'Scheduled post')}</div>`).join('')}
    ${list.length || ext.length ? '' : `<button class="soc-add" data-act="soc-add" data-date="${d}" aria-label="Add a post on ${niceDate(d)}">+</button>`}</div>`;
  }).join('')}</div>
  ${undated.length ? `<h3 style="margin-top:18px">No date yet <span class="muted small">${undated.length}</span></h3><div class="inline">${undated.map(p => `<button class="soc-chip st-${p.stage}" data-act="soc-edit" data-id="${p.id}">${esc(p.title || '(untitled)')}</button>`).join('')}</div>` : ''}`;
}
function socDescriptCard() {
  const list = socRemote && Array.isArray(socRemote.descript) ? socRemote.descript : null;
  if (!list) return '';
  return `<div class="card" style="margin-top:18px"><h3>Recent Descript projects <span class="muted small">${socRemote.descriptAt ? 'as of ' + esc(new Date(socRemote.descriptAt).toLocaleString()) : ''}</span></h3>${list.length ? `<ul class="rows">${list.slice(0, 10).map(p => `<li class="row"><span class="grow"><b>${esc(p.name)}</b>${p.updated ? `<br><span class="small muted">Edited ${esc(niceDate(String(p.updated).slice(0, 10)))}</span>` : ''}</span></li>`).join('')}</ul>` : '<p class="small muted">No Descript projects yet.</p>'}</div>`;
}
function socSyncedCard(so) {
  const s = socSynced(so);
  const name = esc(so.links.schedulerName || 'your scheduler');
  if (!s || !s.at) return `<div class="card" style="margin-top:18px"><h3>What's queued in ${name}</h3><p class="small muted">Porchside can't read ${name} from this page, because that takes a private key and this page is public. Once your queue is filled in each morning, the posts ${name} has scheduled show here and on the calendar. Until then, paste each post's ${name} link on the post.</p></div>`;
  const list = Array.isArray(s.scheduled) ? s.scheduled : [];
  return `<div class="card" style="margin-top:18px"><h3>What's queued in ${name} <span class="muted small">as of ${esc(niceDate(s.at))}</span></h3>${list.length ? `<ul class="rows">${list.slice(0, 20).map(x => `<li class="row"><span class="grow"><b>${esc(x.text || 'Scheduled post')}</b><br><span class="small muted">${esc(niceDate(x.date))}${x.time ? ' · ' + esc(x.time) : ''}${x.nets ? ' · ' + esc([].concat(x.nets).join(', ')) : ''}</span></span></li>`).join('')}</ul>` : `<p class="small muted">Nothing is queued in ${name} right now.</p>`}</div>`;
}

function socForm(id, date) {
  const so = socState();
  const p = id ? so.posts.find(x => x.id === id) : { title: '', date: date || '', time: '', stage: 'idea', pillar: 'teach', format: 'reel', nets: ['instagram'], caption: '', notes: '', editUrl: '', schedUrl: '', mediaUrl: '' };
  if (!p) return;
  const L = so.links;
  const b = modal(`<h2>${id ? 'Edit post' : 'New post'}</h2><form id="socf"><div class="grid2">
  <label class="f wide"><span>Title or hook</span><input name="title" required value="${esc(p.title)}" placeholder="What the post is about"></label>
  <label class="f"><span>Post date</span><input type="date" name="date" value="${esc(p.date)}"></label><label class="f"><span>Time</span><input type="time" name="time" value="${esc(p.time)}"></label>
  <label class="f"><span>Stage</span><select name="stage">${SOC_STAGES.map(([k, v]) => `<option value="${k}"${p.stage === k ? ' selected' : ''}>${v}</option>`).join('')}</select></label>
  <label class="f"><span>Pillar</span><select name="pillar">${Object.entries(SOC_PILLARS).map(([k, v]) => `<option value="${k}"${p.pillar === k ? ' selected' : ''}>${v}</option>`).join('')}</select></label>
  <label class="f"><span>Format</span><select name="format">${Object.entries(SOC_FORMATS).map(([k, v]) => `<option value="${k}"${p.format === k ? ' selected' : ''}>${v}</option>`).join('')}</select></label>
  <div class="f"><span>Where it goes</span><div class="inline">${Object.entries(SOC_NETS).map(([k, v]) => `<label class="check"><input type="checkbox" name="nets" value="${k}"${(p.nets || []).includes(k) ? ' checked' : ''}> ${v}</label>`).join('')}</div></div>
  <label class="f wide"><span>Caption or script</span><textarea name="caption" rows="4">${esc(p.caption)}</textarea></label>
  <label class="f wide"><span>${esc(L.editorName || 'Editor')} link</span><input name="editUrl" inputmode="url" value="${esc(p.editUrl)}" placeholder="https:// link to the project"></label>
  <label class="f wide"><span>${esc(L.schedulerName || 'Scheduler')} link</span><input name="schedUrl" inputmode="url" value="${esc(p.schedUrl)}" placeholder="https:// link to the scheduled post"></label>
  <label class="f wide"><span>Clips or media folder</span><input name="mediaUrl" inputmode="url" value="${esc(p.mediaUrl)}" placeholder="https:// Drive folder with the footage"></label>
  <label class="f wide"><span>Notes</span><textarea name="notes" rows="2">${esc(p.notes)}</textarea></label></div>
  ${id ? `<div class="inline" style="margin-bottom:10px">${[['editUrl', 'Open edit'], ['schedUrl', 'Open schedule'], ['mediaUrl', 'Open clips']].map(([k, l]) => safeUrl(p[k]) ? `<a class="btn sm" href="${esc(safeUrl(p[k]))}" target="_blank" rel="noopener">${l}</a>` : '').join('')}${p.caption ? '<button type="button" class="btn sm" data-copy>Copy caption</button>' : ''}</div>` : ''}
  <p class="small muted">Links must start with https://. Porchside only opens them; it never posts or schedules.</p>
  <div class="mf">${id ? '<button type="button" class="btn ghost" data-del>Delete</button>' : ''}<button type="button" class="btn" data-x>Cancel</button><button class="btn pri">Save</button></div></form>`, { wide: true });
  b.querySelector('[data-x]').onclick = closeModal;
  const cp = b.querySelector('[data-copy]'); if (cp) cp.onclick = () => { navigator.clipboard && navigator.clipboard.writeText(p.caption).then(() => toast('Caption copied'), () => toast('Could not copy')); };
  const del = b.querySelector('[data-del]'); if (del) del.onclick = () => { if (!confirm('Delete this post from your calendar? This does not touch ' + (L.schedulerName || 'your scheduler') + '.')) return; so.posts = so.posts.filter(x => x.id !== id); save(); closeModal(); toast('Post deleted'); rerender(); };
  $('#socf').onsubmit = e => {
    e.preventDefault(); const fd = new FormData(e.target); const f = Object.fromEntries(fd);
    const bad = ['editUrl', 'schedUrl', 'mediaUrl'].filter(k => f[k].trim() && !safeUrl(f[k]));
    if (bad.length) { toast('Links must start with https://'); return; }
    const x = id ? p : { id: uid(), created: today() };
    Object.assign(x, { title: f.title.trim(), date: f.date || '', time: f.time || '', stage: SOC_STAGE[f.stage] ? f.stage : 'idea', pillar: SOC_PILLARS[f.pillar] ? f.pillar : 'other', format: SOC_FORMATS[f.format] ? f.format : 'reel', nets: fd.getAll('nets').filter(n => SOC_NETS[n]), caption: f.caption, notes: f.notes, editUrl: safeUrl(f.editUrl), schedUrl: safeUrl(f.schedUrl), mediaUrl: safeUrl(f.mediaUrl), updated: today() });
    if (!id) so.posts.push(x);
    save(); closeModal(); toast('Saved'); rerender();
  };
}
function socSettingsForm() {
  const so = socState(), L = so.links;
  const b = modal(`<h2>Social settings</h2><form id="socs"><div class="grid2">
  <label class="f"><span>Posts a week goal</span><input name="goal" inputmode="numeric" value="${esc(so.goalPerWeek)}"></label><span></span>
  <label class="f"><span>Editor name</span><input name="editorName" value="${esc(L.editorName)}"></label><label class="f"><span>Editor link</span><input name="editor" inputmode="url" value="${esc(L.editor)}"></label>
  <label class="f"><span>Scheduler name</span><input name="schedulerName" value="${esc(L.schedulerName)}"></label><label class="f"><span>Scheduler link</span><input name="scheduler" inputmode="url" value="${esc(L.scheduler)}"></label></div>
  <p class="small muted">These are the buttons at the top of Social. Links must start with https://.</p>
  <div class="mf"><button type="button" class="btn" data-x>Cancel</button><button class="btn pri">Save</button></div></form>`);
  b.querySelector('[data-x]').onclick = closeModal;
  $('#socs').onsubmit = e => {
    e.preventDefault(); const f = Object.fromEntries(new FormData(e.target));
    if ((f.editor.trim() && !safeUrl(f.editor)) || (f.scheduler.trim() && !safeUrl(f.scheduler))) { toast('Links must start with https://'); return; }
    so.goalPerWeek = Math.max(1, Math.min(50, parseInt(f.goal, 10) || 7));
    Object.assign(L, { editorName: f.editorName.trim().slice(0, 40), editor: safeUrl(f.editor), schedulerName: f.schedulerName.trim().slice(0, 40), scheduler: safeUrl(f.scheduler) });
    save(); closeModal(); toast('Saved'); rerender();
  };
}
/* ---------- Integrations (Settings) ----------
   Each agent connects their own apps here. The keys go straight from this page to
   Porchside's private server (api.porchsidecrm.com/integrations), which checks them,
   keeps them encrypted and pulls each agent's data into the Social tab. This page never
   stores or shows a key. When the server can't be reached, the rows say so. */
const INTEG_API = 'https://api.porchsidecrm.com/integrations';
const INTEGRATIONS = [
  { k: 'metricool', name: 'Metricool', what: 'Scheduling for Instagram, Facebook, TikTok and YouTube', url: 'https://app.metricool.com/',
    fields: [['token', 'Metricool API token', 'In Metricool: Account settings, then API. Metricool shows it on its Advanced plan or above.', true], ['userId', 'Metricool user ID', 'The number after userId= in the address bar when you open a brand in Metricool.', false]] },
  { k: 'descript', name: 'Descript', what: 'Video editing for reels and long videos', url: 'https://web.descript.com/',
    fields: [['token', 'Descript API token', 'In Descript: App settings, then API tokens. Make one for the Drive you use.', true]] },
  { k: 'tracerfy', name: 'Tracerfy', what: 'Looks up missing phone numbers for your 1st and 2nd tiers', url: 'https://tracerfy.com/',
    fields: [['token', 'Tracerfy API key', 'In Tracerfy: open the menu at the top right, then your account settings.', true]] },
  { k: 'sierra', name: 'Sierra Interactive', what: 'Brings your Sierra leads into Porchside so you can work them here. Sierra stays as it is', url: 'https://www.sierrainteractive.com/',
    fields: [['apiKey', 'Sierra API key', 'In Sierra: the gear icon, then Integrations, then Sierra Interactive. Only a Sierra admin can see it.', true],
      ['agentEmail', 'Only leads assigned to (optional)', 'An agent\'s Sierra login email, to bring in only that agent\'s leads. Leave it empty for every active lead.', false, true, 'email']] }
];
let integState = { at: 0, up: null, connected: [], busy: false };
async function integToken() {
  if (typeof sb === 'undefined' || !sb || typeof me === 'undefined' || !me) return null;
  try { const { data } = await sb.auth.getSession(); const s = data && data.session; return s ? (s.access_token || s.token || null) : null; } catch (e) { return null; }
}
async function integFetch(path, opts = {}) {
  const t = await integToken(); if (!t) throw Object.assign(new Error('Sign in to Porchside first.'), { code: 'auth' });
  const r = await fetch(INTEG_API + path, { ...opts, headers: { Authorization: 'Bearer ' + t, 'Content-Type': 'application/json' }, signal: AbortSignal.timeout(25000) });
  const body = await r.json().catch(() => ({}));
  if (!r.ok) throw Object.assign(new Error(body.error || ('Porchside server answered ' + r.status)), { status: r.status });
  return body;
}
function integLoad(force) {
  if (integState.busy || (!force && Date.now() - integState.at < 120000)) return;
  integState.busy = true;
  integFetch('/status').then(b => { integState = { at: Date.now(), up: true, connected: b.connected || [], busy: false }; })
    .catch(e => { integState = { at: Date.now(), up: e.code === 'auth' ? null : (e.status ? true : false), connected: [], busy: false }; })
    .finally(() => { integState.busy = false; if (route === 'settings') rerender(); });
}
function integRow(i) {
  const c = integState.connected.find(x => x.app === i.k);
  const sy = socRemote, copied = i.k === 'metricool' && !c && sy && sy.at && sy.metricoolAt === undefined;
  let line = esc(i.what) + '.', tag, btns;
  if (c) {
    line += c.lastError ? ` Last pull didn't work: ${esc(c.lastError)}` : c.lastSyncAt ? ` Last pulled ${esc(new Date(c.lastSyncAt).toLocaleString())}.` : ' First pull is running.';
    if (i.k === 'tracerfy' && sy && sy.tracerfy && typeof sy.tracerfy.credits === 'number') line += ` ${sy.tracerfy.credits.toLocaleString()} credits left.`;
    if (i.k === 'sierra' && sy && sy.sierra && Array.isArray(sy.sierra.leads)) line += ` ${sy.sierra.leads.length.toLocaleString()} active leads read${sy.sierra.capped ? ` (the newest ${sy.sierra.leads.length.toLocaleString()} of ${Number(sy.sierra.total).toLocaleString()})` : ''}.`;
    if (c.brands && c.brands.length) line += ' Brands: ' + c.brands.map(b => esc(b.label)).join(', ') + '.';
    tag = `<span class="tag ${c.lastError ? 'warn' : 'good'}">${c.lastError ? 'Needs a look' : 'Connected'}</span>`;
    btns = `${i.k === 'sierra' ? '<button class="btn sm pri" data-act="sierra-import">Import leads</button>' : ''}<button class="btn sm" data-act="integ-sync" data-k="${i.k}">${i.k === 'tracerfy' ? 'Check now' : 'Pull now'}</button><button class="btn sm ghost" data-act="integ-disconnect" data-k="${i.k}">Disconnect</button>`;
  } else {
    if (copied) line += ' Your schedule is also copied in each morning, last on ' + esc(niceDate(String(sy.at).slice(0, 10))) + '.';
    tag = integState.up === false ? '<span class="tag warn">Server not reachable</span>' : integState.up === null && !integState.at ? '<span class="tag">Checking</span>' : '<span class="tag">Not connected</span>';
    btns = `<button class="btn sm${integState.up ? ' pri' : ''}" data-act="integ-connect" data-k="${i.k}">Connect</button>`;
  }
  return `<li class="row"><div class="row-main"><div class="row-t">${esc(i.name)}</div><div class="row-s">${line}</div></div><div class="row-act">${tag}${btns}</div></li>`;
}
function integrationsCard() {
  socLoadRemote(); integLoad();
  return `<div class="card"><h3>Integrations</h3><p class="small muted">Connect the apps you already use, with your own keys. Porchside keeps them locked on its private server, never posts or schedules for you. Metricool and Descript fill your Social tab. Tracerfy is used only while automatic lookups are on. Sierra is only read, never changed.</p>
  <ul class="rows" style="margin-top:8px">
  <li class="row"><div class="row-main"><div class="row-t">Lofty</div><div class="row-s">${relayOnSafe() ? 'Linked in this browser through your Lofty relay.' : 'Your Lofty relay is saved per browser and per web address, so this browser needs it once. Enter your relay address and password in Mirror Lofty activity on this page.'}</div></div><div class="row-act"><span class="tag${relayOnSafe() ? ' good' : ' warn'}">${relayOnSafe() ? 'Linked here' : 'Not linked in this browser'}</span>${relayOnSafe() ? '' : '<button class="btn sm" data-act="integ-lofty">Set up</button>'}</div></li>
  ${INTEGRATIONS.map(integRow).join('')}
  </ul>${integState.up === false ? '<p class="small muted" style="margin-top:8px">Porchside\'s private server isn\'t answering yet, so Connect can\'t finish. Nothing is lost; try again once it\'s running.</p>' : ''}</div>`;
}
const relayOnSafe = () => { try { return typeof relayOn === 'function' && !!relayOn(); } catch (e) { return false; } };
function integConnect(k) {
  const i = INTEGRATIONS.find(x => x.k === k); if (!i) return;
  if (integState.up === false) {
    const b = modal(`<h2>Connect ${esc(i.name)}</h2><p>Porchside's private server isn't answering yet, so ${esc(i.name)} can't be connected right now.</p>${i.k === 'tracerfy' ? '' : `<p class="small muted">Until it is, add each post's ${esc(i.name)} link on the post in Social.</p>`}<div class="mf"><button type="button" class="btn" data-x>Close</button><a class="btn pri" href="${esc(safeUrl(i.url))}" target="_blank" rel="noopener">Open ${esc(i.name)}</a></div>`);
    b.querySelector('[data-x]').onclick = closeModal; return;
  }
  const b = modal(`<h2>Connect ${esc(i.name)}</h2><form id="integf" autocomplete="off">${i.fields.map(([n, label, help, secret, opt, kind]) => `<label class="f"><span>${esc(label)}</span><input name="${n}" ${secret ? 'type="password" autocomplete="new-password"' : kind === 'email' ? 'type="email" autocomplete="off"' : 'inputmode="numeric" autocomplete="off"'}${opt ? '' : ' required'} spellcheck="false"><small class="muted">${esc(help)}</small></label>`).join('')}
  <p class="small muted">Porchside sends this straight to its private server, checks it with ${esc(i.name)}, and keeps it encrypted. It's never shown again, and Disconnect deletes it.</p>
  <p class="small crit-t" id="integerr" hidden></p>
  <div class="mf"><button type="button" class="btn" data-x>Cancel</button><button class="btn pri" id="integgo">Connect</button></div></form>`);
  b.querySelector('[data-x]').onclick = closeModal;
  $('#integf').onsubmit = async e => {
    e.preventDefault(); const f = Object.fromEntries(new FormData(e.target)); const go = $('#integgo'), er = $('#integerr');
    go.disabled = true; go.textContent = 'Checking…'; er.hidden = true;
    try { await integFetch('/' + k, { method: 'POST', body: JSON.stringify(f) }); e.target.reset(); closeModal(); toast(i.name + ' connected'); socRemoteAt = 0; integLoad(true); }
    catch (x) { er.textContent = x.message; er.hidden = false; go.disabled = false; go.textContent = 'Connect'; }
  };
}
async function integAction(k, what) {
  const i = INTEGRATIONS.find(x => x.k === k); if (!i) return;
  if (what === 'disconnect' && !confirm('Disconnect ' + i.name + '? Porchside deletes the key it keeps for it.')) return;
  try {
    if (what === 'sync') { toast('Pulling from ' + i.name + '…'); await integFetch('/' + k + '/sync', { method: 'POST' }); toast('Pulled from ' + i.name); }
    else { await integFetch('/' + k, { method: 'DELETE' }); toast(i.name + ' disconnected'); }
    socRemoteAt = 0; integLoad(true);
  } catch (x) { toast(x.message); }
}
document.addEventListener('click', e => {
  const a = e.target.closest('[data-act]'); if (!a) return;
  const act = a.dataset.act;
  if (act === 'integ-connect') { integConnect(a.dataset.k); return; }
  if (act === 'integ-sync' || act === 'integ-disconnect') { integAction(a.dataset.k, act === 'integ-sync' ? 'sync' : 'disconnect'); return; }
  if (act === 'integ-lofty') { const el = document.getElementById('lofty-connect'); if (el) { el.scrollIntoView({ behavior: 'smooth', block: 'start' }); const u = document.getElementById('lr-url'); if (u) u.focus(); } return; }
  if (act === 'soc-add') { e.preventDefault(); socForm(null, a.dataset.date || ''); }
  else if (act === 'soc-edit') { e.preventDefault(); socForm(a.dataset.id); }
  else if (act === 'soc-view') { socView = a.dataset.v === 'calendar' ? 'calendar' : 'board'; rerender(); }
  else if (act === 'soc-settings') socSettingsForm();
});
