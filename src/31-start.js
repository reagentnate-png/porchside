/* ============================================================
   Start page: the general consultation (/talk) and agent (/agents) forms on your own site.
   - A consultation joins the person with the same phone or email whose name fits, or adds them (source "General
     consultation"). Buying, selling or investing raises a hand for just those, so "Hand these to Lofty" has the right
     tags. Renting, a question or not sure raises no path: they go to the top of the call list and wait on Today.
   - An agent is tagged "Agent recruit" plus what they picked, and stays out of buyer and seller follow-up:
     no hand-raise, no Lofty, no Fast Five, not on the call list. They have their own list on Today and in your sphere.
   Porchside sends nothing to either of them.
   ============================================================ */
Object.assign(ACT_KINDS, { startpage: 'Filled out your start page' }); NOT_TOUCH.add('startpage');
const ST_TOPICS = { buying: 'Buying', selling: 'Selling', investing: 'Investing', renting: 'Renting', question: 'Just a question', unsure: 'Not sure yet' };
const ST_PATH = { buying: 'buyer', selling: 'seller', investing: 'investor' };
const ST_AGENT = { lpt: 'Joining LPT Realty', community: 'Agent community list', team: 'Joining your team' };
const ST_AGENT_TAG = { lpt: 'Agent: LPT', community: 'Agent: Community', team: 'Agent: Team' };
const ST_LIC = { yes: 'Licensed', working: 'Working on a license', no: 'Not licensed yet' };
const RECRUIT_TAG = 'Agent recruit';
const isRecruit = c => tagList(c).includes(RECRUIT_TAG);
let stBusy = false, stAt = 0;
const stPicked = x => x.topics.map(t => (x.kind === 'agent' ? ST_AGENT : ST_TOPICS)[t] || t).join(', ');
const stNote = x => [x.kind === 'agent' ? 'An agent asked about: ' + stPicked(x) : 'Asked for a general consultation: ' + stPicked(x), x.timeline ? 'Timing: ' + (TIMELINES[x.timeline] || x.timeline) : '', x.license ? ST_LIC[x.license] : '', x.area ? 'Works in: ' + x.area : '',
  x.message ? 'Said: ' + x.message : '', x.source ? 'Came from: ' + x.source : '', x.consent ? 'Agreed to texts and emails on ' + new Date(x.at).toLocaleString() + ': "' + x.consentText + '"' : 'Did not agree to texts or emails'].filter(Boolean).join(' · ');
function stFile(x, r) {
  const note = stNote(x); let c = afMatch({ first: r.first, last: r.last || '', phone: r.phone, email: r.email }).sure;
  if (!c) { c = { id: 'st' + x.id.replace(/-/g, '').slice(0, 14), first: x.first, last: x.last, phone: '', email: r.email || '', address: '', tier: '', source: x.kind === 'agent' ? 'Agent interest' : 'General consultation', tags: '', created: today(), lat: null, lng: null, notes: '' }; S.contacts.push(c); }
  if (!c.email) c.email = r.email || '';
  setPhones(c, [...allPhones(c), normPhone(r.phone)]);
  c.notes = [c.notes, note].filter(Boolean).join('\n'); x.cid = c.id;
  if (x.kind === 'agent') { setTag(c, RECRUIT_TAG, true); x.topics.forEach(t => ST_AGENT_TAG[t] && setTag(c, ST_AGENT_TAG[t], true)); }
  else if (!c.dnc) {
    const had = c.paths || (c.path ? [c.path] : []), add = x.topics.map(t => ST_PATH[t]).filter(p => p && !had.includes(p));
    if (add.length) handRaise(c, [...had, ...add], x.timeline || c.timeline || '12+', c.units || 0, 'Asked for a consultation on your start page' + (x.message ? ': ' + x.message : ''));
    c.raised = { at: iso(new Date(x.at)), how: HR_HOW[3] };
  }
  logAct('contact', c.id, 'startpage', x.consent ? 'optin' : 'nooptin', note);
}
async function pullStart(force) {
  if (stBusy || typeof sb === 'undefined' || !sb || typeof me === 'undefined' || !me || !S || S.sample) return;
  if (!force && Date.now() - stAt < 2 * 60 * 1000) return; stBusy = true; stAt = Date.now();
  try {
    await cloudFresh();
    const { data, error } = await sb.from('start_intake').select('*').order('created_at').limit(5000);
    if (error || !data || !data.length) return;
    S.startForms = S.startForms || []; const unmarked = [], known = new Set(S.startForms.map(x => x.id)); let n = 0;
    for (const r of data) {
      if (!r.imported_at) unmarked.push(r.id);
      if (known.has(r.id)) continue;
      const x = { id: r.id, kind: r.kind, at: r.created_at, first: String(r.first || '').trim(), last: String(r.last || '').trim(), topics: r.topics || [], timeline: r.timeline || '', license: r.license || '', area: r.area || '', message: r.message || '', source: r.source || '', consent: !!r.consent, consentText: r.consent_text || '', cid: '', done: false };
      stFile(x, r); S.startForms.unshift(x); known.add(r.id); n++;
    }
    if (n) {
      save(); clearTimeout(cloudT); cloudDirty = true; await pushCloud(); if (cloudDirty) return;
      toast(n + ' new from your start page');
    }
    const mark = unmarked.filter(id => S.startForms.some(x => x.id === id));
    if (mark.length) await sb.from('start_intake').update({ imported_at: new Date().toISOString() }).in('id', mark);
    if (n && (route === 'today' || route === 'contacts')) rerender();
  } catch (e) { /* the table may not exist yet, or the network hiccuped; the next visit to Today tries again */ }
  finally { stBusy = false; }
}
function stRow(x) {
  const c = byId('contacts', x.cid); if (!c) return '';
  const ph = allPhones(c)[0], bits = [stPicked(x), x.timeline ? TIMELINES[x.timeline] : '', x.license ? ST_LIC[x.license] : '', x.area].filter(Boolean);
  const calls = ph ? `<a class="btn sm pri" href="${telHref(ph)}" data-act="open-log" data-type="contact" data-id="${c.id}" data-kind="call">Call</a>${x.consent ? `<a class="btn sm" href="${smsHref(ph)}" data-act="open-log" data-type="contact" data-id="${c.id}" data-kind="text">Text</a>` : ''}` : '';
  return `<li class="row sev-3"><div class="row-main"><div class="row-t">${esc(fullName(c))} · ${esc(niceDate(iso(new Date(x.at))))}</div><div class="row-s">${esc(bits.join(' · '))}${x.message ? '<br>Said: ' + esc(x.message) : ''}<br>${x.consent ? 'Agreed to texts and emails.' : 'Didn\'t agree to texts or emails, so call them.'}</div></div><div class="row-act">${calls}<button class="btn sm" data-act="open-contact" data-id="${c.id}">Open</button><button class="btn sm ghost" data-act="start-done" data-id="${x.id}">Done</button></div></li>`;
}
function startTodaySection() {
  const open = (S.startForms || []).filter(x => !x.done && byId('contacts', x.cid)), part = (k, id, h) => { const l = open.filter(x => x.kind === k); return l.length ? `<h2 id="${id}">${h}</h2><ul class="rows">${l.map(stRow).join('')}</ul>` : ''; };
  return part('consult', 'startconsults', 'Wants a consultation') + part('agent', 'startagents', 'Agents who want in');
}
document.addEventListener('click', e => {
  const a = e.target.closest('[data-act="start-done"]'); if (!a) return; e.preventDefault(); e.stopPropagation();
  const x = (S.startForms || []).find(f => f.id === a.dataset.id); if (!x) return; x.done = true; x.doneAt = today(); save(); toast('Marked done'); rerender();
}, true);
/* Agents never get the calls meant for buyers and sellers. Someone already in your sphere keeps their rhythm. */
{ const _open = clOpen; clOpen = (type, x) => _open(type, x) && !(type === 'contact' && isRecruit(x) && !TIERS.includes(x.tier) && !x.handoff); }
/* A merge keeps the form's answer with the person who stays */
{ const _merge = mergeContacts; mergeContacts = function (keepId, dupId, pick) { const ok = _merge(keepId, dupId, pick); if (ok !== false && S.startForms) { for (const x of S.startForms) if (x.cid === dupId) x.cid = keepId; save(); } return ok; }; }
/* Show them on Today, and check for new ones whenever Today draws */
{ const _today = goalsTodaySection; goalsTodaySection = function () { setTimeout(() => pullStart(false), 0); return startTodaySection() + _today(); }; }
