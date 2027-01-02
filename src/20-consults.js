/* ============================================================
   Buyer consults: people book themselves at start.reagentnathaniel.com/book.
   Each booking adds (or finds) the person in your sphere, raises
   their hand as a buyer, opens a buyer deal at Consult, and shows
   (a general consultation from the start page does neither of those)
   on Today with their answers and a confirmation draft you send.
   Porchside sends nothing itself.
   ============================================================ */
const BOOK_ID = 'buyer-consult', BOOK_URL = 'https://start.reagentnathaniel.com/book/', BOOK_TZ = 'America/Detroit';
Object.assign(ACT_KINDS, { consultbook: 'Booked a consult', consultcancel: 'Cancelled their consult' });
const cGen = r => !!r && r.kind === 'general'; /* a consultation on anything, not a buyer consult */ NOT_TOUCH.add('consultbook'); NOT_TOUCH.add('consultcancel');
NAV.splice(NAV.findIndex(n => n[0] === 'events') + 1, 0, ['consults', 'Consults']);
NAV_GROUPS.find(g => g[0] === 'People')[1].push('consults');
ICONS.consults = '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4M9 15l2 2 4-4"/>';
const C_FIN = { approved: 'Pre-approved', talking: 'Talking with a lender', 'not-started': "Hasn't started on financing", cash: 'Paying cash', unsure: 'Not sure about financing' };
const C_FMT = { phone: 'phone call', video: 'video call', person: 'in person' };
const C_DAYS = { 1: 'Monday', 2: 'Tuesday', 3: 'Wednesday', 4: 'Thursday', 5: 'Friday', 6: 'Saturday', 7: 'Sunday' };
let consultBusy = false, consultAt = 0, consultPage = null, consultRows = [], consultBlocks = [], consultErr = '';
const cWhen = iso => new Intl.DateTimeFormat('en-US', { timeZone: BOOK_TZ, weekday: 'long', month: 'short', day: 'numeric' }).format(new Date(iso)) + ' at ' + new Intl.DateTimeFormat('en-US', { timeZone: BOOK_TZ, hour: 'numeric', minute: '2-digit' }).format(new Date(iso));
/* A Detroit date and time as an exact moment, right on both sides of daylight saving */
function cMoment(date, time) {
  const want = Date.parse(date + 'T' + time + ':00Z'); let t = want;
  for (let i = 0; i < 2; i++) { const p = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone: BOOK_TZ, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' }).formatToParts(new Date(t)).map(x => [x.type, x.value])); t += want - Date.parse(`${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}:00Z`); }
  return new Date(t).toISOString();
}
const cNote = r => [`Booked a ${cGen(r) ? 'general consultation' : 'buyer consult'} for ${cWhen(r.starts)} (${C_FMT[r.format]})`, ...(cGen(r) ? ['Wants to talk about: ' + r.motivation] : ['Where: ' + r.area, 'Why: ' + r.motivation, 'When: ' + (TIMELINES[r.timeline] || r.timeline), C_FIN[r.financing]]), r.has_agent === 'yes' ? 'Says they signed with another agent' : r.has_agent === 'unsure' ? 'Not sure if they signed with another agent' : '', r.note ? 'Note: ' + r.note : '', r.source ? 'Came from: ' + r.source : '', r.consent ? 'Agreed to calls and texts on ' + new Date(r.created_at).toLocaleString() + ': "' + (r.consent_text || '') + '"' : 'Did not opt in to marketing calls or texts'].filter(Boolean).join(' · ');

async function pullConsults(force) {
  if (consultBusy || typeof sb === 'undefined' || !sb || typeof me === 'undefined' || !me || !S || S.sample) return;
  if (!force && Date.now() - consultAt < 2 * 60 * 1000) return; consultBusy = true; consultAt = Date.now();
  try {
    const { data, error } = await sb.from('consult_bookings').select('*').order('created_at').limit(2000);
    if (error || !data) { consultErr = 'The booking page isn\'t set up on this account yet.'; return; }
    consultErr = ''; consultRows = data; S.consults = S.consults || []; let added = 0, changed = 0;
    for (const r of data) {
      const had = S.consults.find(x => x.rowId === r.id);
      if (had) {
        if (r.status === 'cancelled' && had.status !== 'cancelled') { had.status = 'cancelled'; had.by = r.cancelled_by || ''; had.done = r.cancelled_by !== 'buyer'; logAct('contact', had.cid, 'consultcancel', '', 'Was set for ' + cWhen(r.starts)); changed++; }
        if ((r.calendar_event_id || '') !== (had.cal || '')) { had.cal = r.calendar_event_id || ''; changed++; }
        continue;
      }
      const em = String(r.email || '').trim().toLowerCase(), ph = mDigits(r.phone || '');
      let c = S.contacts.find(x => (em && String(x.email || '').toLowerCase() === em) || (ph.length === 10 && allPhones(x).some(p => mDigits(p) === ph)));
      if (!c) { const parts = String(r.name || '').trim().split(/\s+/); c = { id: uid(), first: parts.shift() || '', last: parts.join(' '), phone: '', email: r.email || '', address: '', tier: '', source: cGen(r) ? 'General consultation' : 'Website: buyer consult', tags: '', created: today(), lat: null, lng: null, notes: '' }; S.contacts.push(c); }
      if (!c.email) c.email = r.email || '';
      setPhones(c, [...allPhones(c), r.phone || '']);
      const note = cNote(r); c.notes = [c.notes, note].filter(Boolean).join('\n');
      const live = r.status === 'booked';
      if (live && !cGen(r) && r.has_agent !== 'yes' && !c.dnc) {
        handRaise(c, ['buyer'], r.timeline, 0, 'Booked a consult on your page');
        if (!S.deals.some(d => d.type === 'buyer' && d.srcType === 'contact' && d.srcId === c.id && !isClosed(d) && d.stage !== 'Lost')) S.deals.push({ id: uid(), type: 'buyer', name: fullName(c), stage: 'Consult', price: S.settings.soi.price, commPct: S.settings.soi.commPct, srcType: 'contact', srcId: c.id, source: leadSource(c, 'contact') || 'Website', created: today(), updated: today(), closeDate: '' });
      }
      logAct('contact', c.id, 'consultbook', live ? 'appt' : '', note);
      S.consults.unshift({ rowId: r.id, cid: c.id, starts: r.starts, ends: r.ends, format: r.format, status: r.status, kind: r.kind || 'buyer', by: r.cancelled_by || '', agent: r.has_agent, cal: r.calendar_event_id || '', done: !live });
      added++;
    }
    if (added || changed) { save(); if (added) toast(added + ' new consult' + (added === 1 ? '' : 's') + ' booked'); if (route === 'today' || route === 'consults') rerender(); }
  } catch (e) { consultErr = 'Couldn\'t load bookings. Try again in a minute.'; } finally { consultBusy = false; }
}
function consultDraft(x) {
  const c = byId('contacts', x.cid) || {}; const ag = (S.settings.agent || '').split(/\s+/)[0], br = S.settings.brokerage;
  const how = x.format === 'phone' ? 'I\'ll call you then.' : x.format === 'video' ? 'I\'ll send the video link before we meet.' : 'Where\'s a good spot for you to meet?';
  return `Hi ${c.first || 'there'}, it's ${ag && ag !== 'Your' ? ag : 'me'}${br && br !== 'Your Brokerage' ? ' with ' + br : ''}. You're set for ${cWhen(x.starts)}. ${how}${cGen(x) ? '' : ` Here's a short prep packet if you want to look it over first: ${BOOK_URL}prep/`}`;
}
function consultCal(x) {
  const c = byId('contacts', x.cid) || {}; const z = s => new Date(s).toISOString().replace(/[-:]|\.\d{3}/g, '');
  const r = consultRows.find(r => r.id === x.rowId); const info = r ? [`${C_FMT[r.format]} · ${r.phone} · ${r.email}`, ...(cGen(r) ? ['Wants to talk about: ' + r.motivation] : ['Where: ' + r.area, 'Why: ' + r.motivation, 'When: ' + (TIMELINES[r.timeline] || ''), C_FIN[r.financing]]), r.note ? 'Note: ' + r.note : ''].filter(Boolean).join('\n') : '';
  return 'https://calendar.google.com/calendar/render?action=TEMPLATE&text=' + encodeURIComponent((cGen(x) ? 'Consultation: ' : 'Buyer consult: ') + fullName(c)) + '&dates=' + z(x.starts) + '/' + z(x.ends) + '&details=' + encodeURIComponent(info);
}
function consultRow(x) {
  const c = byId('contacts', x.cid) || {}; const r = consultRows.find(r => r.id === x.rowId); const ph = allPhones(c)[0];
  if (x.status === 'cancelled') return `<li class="row sev-2"><div class="row-main"><div class="row-t">${esc(fullName(c))} cancelled ${esc(cWhen(x.starts))}</div><div class="row-s">Reach out to find a new time.</div></div><div class="row-act">${ph ? `<a class="btn sm" href="${telHref(ph)}" data-act="open-log" data-type="contact" data-id="${c.id}" data-kind="call">Call</a>` : ''}<button class="btn sm" data-act="open-contact" data-id="${c.id || ''}">Open</button><button class="btn sm pri" data-act="consult-done" data-id="${x.rowId}">Done</button></div></li>`;
  const text = consultDraft(x), past = new Date(x.ends) < new Date();
  return `<li class="row sev-3"><div class="row-main"><div class="row-t">${esc(fullName(c))} · ${esc(cWhen(x.starts))}</div><div class="row-s">${cGen(x) ? 'General consultation · ' : ''}${esc(C_FMT[x.format] || '')}${r ? `${cGen(x) ? '' : ` · ${esc(r.area)} · ${esc(TIMELINES[r.timeline] || '')} · ${esc(C_FIN[r.financing] || '')}`}<br>${cGen(x) ? 'About' : 'Why'}: ${esc(r.motivation)}${r.note ? '<br>Note: ' + esc(r.note) : ''}` : ''}${x.agent === 'yes' ? '<br><b class="warn-t">Says they signed with another agent.</b> Ask who that agent is and for a copy of the agreement first.' : x.agent === 'unsure' ? '<br><span class="warn-t">Not sure if they signed with another agent.</span> Ask before the consult.' : ''}</div>${past ? '' : `<div class="inline small" style="margin-top:6px"><span class="muted">Confirmation draft:</span>${draftBtns(text, ph, c.email, cGen(x) ? 'Your consultation' : 'Your buyer consult')}</div>`}</div><div class="row-act">${x.cal ? '<span class="tag good">On your calendar</span>' : past ? '' : `<a class="btn sm" target="_blank" rel="noopener" href="${esc(consultCal(x))}">Add to calendar</a>`}<button class="btn sm" data-act="open-contact" data-id="${c.id || ''}">Open</button><button class="btn sm pri" data-act="consult-done" data-id="${x.rowId}">${past ? 'Met' : 'Confirmed'}</button></div></li>`;
}
function consultTodaySection() {
  setTimeout(() => pullConsults(false), 0);
  const now = Date.now(); const list = (S.consults || []).filter(x => x.status === 'cancelled' ? !x.done : new Date(x.ends) < now ? !x.met && now - new Date(x.ends) < 7 * 864e5 : !x.done || daysBetween(today(), iso(new Date(x.starts))) <= 1).sort((a, b) => a.starts.localeCompare(b.starts));
  return list.length ? `<h2 id="consults">Consults</h2><ul class="rows">${list.map(consultRow).join('')}</ul>` : '';
}
/* Draw the section on Today right above the goals page sellers */
if (typeof goalsTodaySection === 'function') { const _goalsToday = goalsTodaySection; goalsTodaySection = function () { return consultTodaySection() + _goalsToday(); }; }

async function loadBookPage() {
  if (typeof sb === 'undefined' || !sb || typeof me === 'undefined' || !me) return;
  const a = await sb.from('booking_pages').select('*').eq('id', BOOK_ID).limit(1); consultPage = (a.data || [])[0] || null;
  const b = await sb.from('booking_busy').select('*').eq('source', 'manual').order('starts').limit(500); consultBlocks = (b.data || []).filter(x => new Date(x.ends) > new Date());
}
views.consults = (main) => {
  const p = consultPage, s = (p && p.settings) || {}, hrs = s.hours || {}, now = new Date();
  const all = (S.consults || []).slice().sort((a, b) => a.starts.localeCompare(b.starts)), up = all.filter(x => x.status === 'booked' && new Date(x.ends) > now), past = all.filter(x => !up.includes(x)).reverse();
  const stale = p && (!p.busy_synced_at || now - new Date(p.busy_synced_at) > 2 * 864e5);
  const num = (k, l, d, min, max) => `<label class="f"><span>${l}</span><input type="number" name="${k}" min="${min}" max="${max}" value="${+s[k] || d}"></label>`;
  main.innerHTML = `<div class="pad"><div class="head"><div><div class="eyebrow">Consults</div><h1>People book themselves</h1><p class="lede">Share one link. Buyers pick an open time, tell you where, why, when and how they'll pay, and get a prep packet. Each booking lands here and on Today, with their card and a buyer deal at Consult. General consultations from your start page land here too, with no buyer deal.</p></div></div>
  ${consultErr ? `<p class="empty">${esc(consultErr)}</p>` : ''}
  ${p ? `<section class="card"><div class="inline" style="justify-content:space-between"><h3 style="margin:0">Your page ${p.published ? '<span class="tag good">Live</span>' : '<span class="tag">Not public yet</span>'}</h3><button class="btn sm ${p.published ? 'ghost' : 'pri'}" data-act="consult-pub" data-on="${p.published ? '' : '1'}">${p.published ? 'Pause booking' : 'Make it public'}</button></div>
  <p class="small" style="margin-top:8px">${esc(BOOK_URL)}</p><div class="inline small"><span class="muted">Copy link for:</span>${[['', 'Anywhere'], ['instagram', 'Instagram'], ['facebook', 'Facebook'], ['email', 'Email'], ['text', 'Text']].map(([k, l]) => `<button class="btn sm" data-act="g-copy" data-text="${esc(BOOK_URL + (k ? '?src=' + k : ''))}">${l}</button>`).join('')}</div>
  <p class="small ${stale ? 'warn-t' : 'muted'}" style="margin-top:8px">${p.busy_synced_at ? `Your Google Calendar was last copied ${esc(cWhen(p.busy_synced_at))}. Times are offered through ${esc(niceDate(iso(new Date(p.busy_through))))}.${stale ? ' That\'s over 2 days ago, so block anything new below.' : ''}` : 'Your Google Calendar hasn\'t been copied yet, so no times are offered.'}</p></section>` : ''}
  <h2>Coming up</h2>${up.length ? `<ul class="rows">${up.map(consultRow).join('')}</ul><p class="small muted">To cancel one from your side: ${up.map(x => `<button class="linkb" data-act="consult-cancel" data-id="${x.rowId}">${esc(fullName(byId('contacts', x.cid) || {}))}</button>`).join(', ')}</p>` : '<div class="rows"><p class="empty">No consults booked yet.</p></div>'}
  ${p ? `<h2>When buyers can book</h2><form id="chf"><div class="rows" style="padding:10px 14px">${Object.entries(C_DAYS).map(([d, l]) => { const h = hrs[d]; return `<div class="inline" style="margin:6px 0"><label class="check" style="min-width:130px"><input type="checkbox" name="on${d}"${h ? ' checked' : ''}> ${l}</label><input type="time" name="a${d}" value="${esc(h ? h[0] : '18:00')}" aria-label="${l} from"><span class="muted">to</span><input type="time" name="b${d}" value="${esc(h ? h[1] : '21:00')}" aria-label="${l} to"></div>`; }).join('')}</div>
  <div class="grid3" style="margin-top:10px">${num('len', 'Minutes per consult', 45, 15, 180)}${num('gap', 'Minutes free around each one', 15, 0, 120)}${num('per_day', 'Most in one day', 3, 1, 10)}${num('notice_h', 'Hours of notice you need', 24, 1, 168)}${num('ahead_d', 'Days ahead they can book', 21, 1, 60)}</div><button class="btn pri" style="margin-top:10px">Save hours</button></form>
  <h2>Block a time</h2><p class="lede" style="margin:-4px 0 10px">Anything on your Google Calendar marked busy is already skipped. Use this for something you just added.</p><form id="cbf" class="inline"><input type="date" name="d" required min="${today()}" aria-label="Date"><input type="time" name="a" required aria-label="From"><span class="muted">to</span><input type="time" name="b" required aria-label="To"><button class="btn">Block it</button></form>
  ${consultBlocks.length ? `<ul class="rows">${consultBlocks.map(b => `<li class="row"><div class="row-main"><div class="row-t">${esc(cWhen(b.starts))} to ${esc(new Intl.DateTimeFormat('en-US', { timeZone: BOOK_TZ, hour: 'numeric', minute: '2-digit' }).format(new Date(b.ends)))}</div></div><div class="row-act"><button class="btn sm ghost" data-act="consult-unblock" data-id="${b.id}">Open it back up</button></div></li>`).join('')}</ul>` : ''}` : ''}
  ${past.length ? `<h2>Past and cancelled</h2><ul class="rows">${past.slice(0, 50).map(x => `<li class="row"><div class="row-main"><div class="row-t"><button class="linkb" data-act="open-contact" data-id="${x.cid}">${esc(fullName(byId('contacts', x.cid) || {}))}</button></div><div class="row-s">${esc(cWhen(x.starts))} · ${x.status === 'cancelled' ? 'cancelled' + (x.by === 'buyer' ? ' by them' : '') : 'met or past'}</div></div></li>`).join('')}</ul>` : ''}</div>`;
  const hf = $('#chf'); if (hf) hf.onsubmit = async e => {
    e.preventDefault(); const f = Object.fromEntries(new FormData(hf)); const hours = {};
    for (const d of Object.keys(C_DAYS)) if (f['on' + d]) { if (!f['a' + d] || !f['b' + d] || f['a' + d] >= f['b' + d]) { toast(C_DAYS[d] + ': the end needs to be after the start'); return; } hours[d] = [f['a' + d], f['b' + d]]; }
    const settings = { ...s, hours }; for (const k of ['len', 'gap', 'per_day', 'notice_h', 'ahead_d']) settings[k] = +f[k] || 0;
    const { error } = await sb.from('booking_pages').update({ settings, updated_at: new Date().toISOString() }).eq('id', BOOK_ID); if (error) { toast('Couldn\'t save. Try again in a minute'); return; }
    toast('Hours saved'); await loadBookPage(); rerender();
  };
  const bf = $('#cbf'); if (bf) bf.onsubmit = async e => {
    e.preventDefault(); const f = Object.fromEntries(new FormData(bf)); if (f.a >= f.b) { toast('The end needs to be after the start'); return; }
    const { error } = await sb.from('booking_busy').insert({ starts: cMoment(f.d, f.a), ends: cMoment(f.d, f.b) }); if (error) { toast('Couldn\'t block it. Try again in a minute'); return; }
    toast('Blocked'); await loadBookPage(); rerender();
  };
  if (!views.consults.loaded || Date.now() - views.consults.loaded > 60000) { views.consults.loaded = Date.now(); Promise.all([loadBookPage(), pullConsults(true)]).then(() => { if (route === 'consults') rerender(); }); }
};
document.addEventListener('click', async ev => {
  const a = ev.target.closest('[data-act^="consult-"]'); if (!a) return; ev.preventDefault(); const d = a.dataset, x = (S.consults || []).find(i => i.rowId === d.id);
  if (d.act === 'consult-done' && x) { if (x.status === 'booked' && new Date(x.ends) < new Date()) { x.met = true; logAct('contact', x.cid, 'meeting', 'conv', cGen(x) ? 'Consultation' : 'Buyer consult'); } x.done = true; save(); rerender(); }
  if (d.act === 'consult-unblock') { const { error } = await sb.from('booking_busy').delete().eq('id', d.id); toast(error ? 'Couldn\'t open it. Try again' : 'Open again'); await loadBookPage(); rerender(); }
  if (d.act === 'consult-pub') { const on = !!d.on; if (on && !(consultPage && consultPage.busy_through)) { toast('Your calendar needs to be copied first'); return; } const { error } = await sb.from('booking_pages').update({ published: on, updated_at: new Date().toISOString() }).eq('id', BOOK_ID); toast(error ? 'Couldn\'t change it. Try again' : on ? 'Your booking page is live' : 'Booking is paused'); await loadBookPage(); rerender(); }
  if (d.act === 'consult-cancel' && x) confirmBox(`Cancel ${esc(fullName(byId('contacts', x.cid) || {}))}'s consult on ${esc(cWhen(x.starts))}? Porchside won't tell them, so reach out yourself.`, 'Cancel it', async () => { const { error } = await sb.from('consult_bookings').update({ status: 'cancelled', cancelled_by: 'agent', updated_at: new Date().toISOString() }).eq('id', x.rowId); toast(error ? 'Couldn\'t cancel. Try again' : 'Cancelled'); await pullConsults(true); rerender(); });
});
/* Look for new bookings whenever a screen draws, at most every two minutes */
const _renderConsults = render;
render = function () { try { if (S && S.contacts) pullConsults(false); } catch (err) { console.error(err); } return _renderConsults.apply(this, arguments); };
