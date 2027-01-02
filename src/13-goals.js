/* ============================================================
   Goals page intake: sellers who fill out /goals/ land here.
   Each submission becomes a seller on the Expireds board (source
   "Goals page") with the consent answer, its exact wording and the
   time it was given. Everyone shows on Today until you mark them
   done: those who didn't opt in to calls get "Reach out yourself".
   Porchside sends nothing to them.
   ============================================================ */
Object.assign(ACT_KINDS, { goalspage: 'Filled out your goals page', mlsintake: 'Added from your MLS expired search' }); NOT_TOUCH.add('goalspage'); NOT_TOUCH.add('mlsintake');
const SITUATIONS = { expired: 'Listing ended', fisbo: 'Selling on their own', other: 'Something else' };
let goalsPulled = 0, goalsBusy = false;
/* Expired owners from the MLS search start with a letter to their mailing address. The letter is a
   starter draft: swap in a letter from your brand package any time by editing the plan in Touch plans. */
const LETTER_PLAN = 'expLetter';
const LETTER_BODY = 'Mail to: {owner}\n{mailto}\n\nDear {first},\n\nI noticed your home on {street} came off the market without selling. That can be frustrating, especially after the work of getting it ready.\n\nI\'m not writing to pitch you. I\'d like to understand your goals first: whether you still want to sell, on what timeline, and what got in the way last time. Some owners decide to wait, some want a fresh plan, and some just want an honest second opinion. Any of those is fine with me.\n\nIf you\'d like to talk it through, call or text me at {phone}.\n\n{agent}\n{brokerage}\n\nIf your home is currently listed with another agent, please disregard this letter.';
function letterPlan() {
  let p = S.plans.find(x => x.key === LETTER_PLAN);
  if (!p) { p = { id: uid(), key: LETTER_PLAN, name: 'Expired owner: letter first', audience: 'expired', repeat: false, steps: [
    { day: 0, kind: 'mailer', title: 'Send a letter', body: LETTER_BODY },
    { day: 7, kind: 'doorknock', title: 'Door knock if the owner lives there', body: 'Only if the letter went to the property itself. Bring a one-page sheet of recent solds nearby. Ask about their goals, not the listing.' },
    { day: 14, kind: 'mailer', title: 'Send a follow-up letter', body: 'Mail to: {owner}\n{mailto}\n\nDear {first},\n\nA quick follow-up on my letter about {street}. If selling is still on your mind, I\'d be glad to share what similar homes nearby sold for and what I\'d do differently. No pressure either way.\n\n{agent} · {phone}\n{brokerage}' }
  ] }; S.plans.push(p); }
  p.steps = p.steps.filter(s => s.title !== 'Find a phone number and check Do Not Call'); /* calls follow a hand-raise instead */
  return p;
}
/* Start the letter plan for MLS expireds that haven't had it yet. Returns how many started. */
function startLetters() {
  const p = letterPlan(); let n = 0;
  for (const e of S.expireds) {
    if (e.source !== 'MLS expired') continue;
    if (S.enroll.some(x => x.planId === p.id && x.tid === e.id)) continue;
    S.enroll.push({ id: uid(), planId: p.id, type: 'expired', tid: e.id, start: today(), next: 0, status: 'active' }); n++;
  }
  return n;
}
const _mergeText0 = mergeText;
mergeText = function (t, type, id) {
  const x = (type === 'expired' && byId('expireds', id)) || {};
  t = String(t || '').replace(/\{mailto\}/g, x.mailAddr || x.address || '').replace(/\{owner\}/g, x.owner || 'Homeowner').replace(/\{phone\}/g, (S.settings && S.settings.phone) || '[your phone: add it in Settings]');
  return _mergeText0(t, type, id);
};
async function pullGoals(force) {
  if (goalsBusy || typeof sb === 'undefined' || !sb || typeof me === 'undefined' || !me || !S || S.sample) return;
  if (!force && Date.now() - goalsPulled < 5 * 60 * 1000) return;
  goalsBusy = true; goalsPulled = Date.now();
  try {
    /* Read every intake row, not only the ones never marked imported. The workspace is saved as one
       record, so another open tab or device with an older copy can save over a fresh import. Checking
       each row against what this workspace actually holds puts any lost seller back on the next visit. */
    const { data, error } = await sb.from('seller_intake').select('*').order('received_at').limit(5000);
    if (error || !data || !data.length) return;
    S.intake = S.intake || [];
    /* One-time repair: earlier imports logged a note, which moved untouched sellers to Working */
    let fixed = 0;
    for (const x of S.intake) { if (x.statusFixed) continue; x.statusFixed = true; const e = byId('expireds', x.expId); if (e && e.status === 'working' && !e.attempts && !S.acts.some(a => a.tid === e.id && !['note', 'mlsintake', 'goalspage'].includes(a.kind))) { e.status = 'new'; e.lastTouch = ''; fixed++; } }
    const started0 = startLetters();
    if (fixed || started0) save();
    const ids = [], unmarked = [];
    for (const r of data) {
      if (!r.imported_at) unmarked.push(r.id);
      if (S.intake.some(x => x.rowId === r.id)) continue;
      const at = String(r.received_at || '');
      const mls = r.source === 'mls-expired';
      if (mls && r.mls_number && S.expireds.some(x => x.mls && x.mls === r.mls_number)) continue;
      ids.push(r.id);
      const note = mls ? ['From your MLS expired search', r.owner_source ? 'Owner from ' + r.owner_source : 'Owner not found yet: check the Tax tab in flexmls', r.mailing_address ? 'Mail to: ' + r.mailing_address : '', 'Call once they raise a hand'].filter(Boolean).join(' · ') : ['From your goals page', SITUATIONS[r.situation], r.timeline, r.goal ? 'Goal: ' + r.goal : '', r.source ? 'Came from: ' + r.source : '',
        r.consent ? 'Agreed to calls and texts on ' + new Date(at).toLocaleString() + ': "' + (r.consent_text || '') + '"' : 'Did not agree to calls or texts from the assistant'].filter(Boolean).join(' · ');
      const e = { id: uid(), address: r.address || '', city: '', zip: '', mls: r.mls_number || '', owner: r.name || '', phone: '', email: r.email || '', mailAddr: r.mailing_address || '',
        price: r.list_price || 0, dom: 0, expDate: r.expired_on || '', beds: 0, baths: 0, sqft: 0, listAgent: '', status: 'new', attempts: 0, lastTouch: '', notes: note, created: today(), source: mls ? 'MLS expired' : 'Goals page' };
      setPhones(e, [r.phone || '']); S.expireds.unshift(e);
      S.intake.unshift({ id: uid(), rowId: r.id, expId: e.id, at, consent: !!r.consent, consentText: r.consent_text || '', situation: r.situation || '', timeline: r.timeline || '', goal: r.goal || '', source: r.source || '', mls, done: false });
      logAct('expired', e.id, mls ? 'mlsintake' : 'goalspage', mls ? '' : r.consent ? 'optin' : 'nooptin', note);
      e.status = 'new'; e.lastTouch = ''; /* being added isn't a touch: a new seller stays New until you reach out */
    }
    if (ids.length) startLetters();
    if (!ids.length && !unmarked.length) { if ((fixed || started0) && (route === 'today' || route === 'expireds')) rerender(); return; }
    if (ids.length) {
      save();
      /* Save to the account now, not after the usual delay, and mark rows imported only once that worked */
      if (typeof pushCloud === 'function' && me) { clearTimeout(cloudT); cloudDirty = true; await pushCloud(); if (cloudDirty) return; }
    }
    const mark = unmarked.filter(id => S.intake.some(x => x.rowId === id) || ids.includes(id));
    if (mark.length) await sb.from('seller_intake').update({ imported_at: new Date().toISOString() }).in('id', mark);
    if ((ids.length || fixed || started0) && (route === 'today' || route === 'expireds')) rerender();
  } catch (e) { /* try again on the next visit to Today */ }
  finally { goalsBusy = false; try { await sendGoalsToLofty(); } catch (e) {} }
}
/* Expired owners who fill in the goals page go to Lofty with the tag "Goals page: Expired", which starts
   the Smart Plan "G1 Goals Page Sellers - Expired" (auto-apply on that tag). Only sign-ups with an email,
   only the "My listing ended" answer, each person once. Uses the Lofty relay this browser is connected to;
   if it isn't connected or Lofty says no, it tries again on the next pull (up to 5 times). */
const GOALS_LOFTY_TAG = 'Goals page: Expired';
const GOALS_TF = { 'In the next 3 months': '1-3', '3 to 6 months': '3-6', '6 to 12 months': '6-12' };
let goalsLoftyBusy = false;
async function sendGoalsToLofty() {
  if (goalsLoftyBusy || typeof relayOn !== 'function' || !relayOn()) return 0;
  const todo = (S.intake || []).filter(x => !x.mls && x.situation === 'expired' && String(x.at || '') >= '2027-01-02' && !x.loftySent && (x.loftyTries || 0) < 5);
  if (!todo.length) return 0;
  goalsLoftyBusy = true; let sent = 0;
  try {
    for (const x of todo) {
      const e = byId('expireds', x.expId); if (!e) { x.loftyTries = 5; continue; }
      const email = String(e.email || '').trim();
      if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) { x.loftyTries = 5; x.loftySkip = 'no email'; continue; }
      const parts = String(e.owner || '').trim().split(/\s+/), first = parts.shift() || '', last = parts.join(' ');
      const P = {
        contact: { first, last, emails: [email], phones: x.consent ? allPhones(e).slice(0, 1) : [], loftyId: e.loftyId || '' },
        tags: [GOALS_LOFTY_TAG],
        leadTypes: [1],
        sellingTimeFrame: GOALS_TF[x.timeline] || '',
        buyingTimeFrame: '',
        note: ['Goals page sign-up ' + (x.at ? new Date(x.at).toLocaleString() : ''), e.address ? 'Home: ' + e.address : '', 'Listing ended', x.timeline ? 'Timeline: ' + x.timeline : '', x.goal ? 'Goal: ' + x.goal : '', x.consent ? 'Agreed to calls and texts: "' + (x.consentText || '') + '"' : 'Did not agree to calls or texts'].filter(Boolean).join('\n')
      };
      try {
        const r = await relayFetch('/api/handoff', { method: 'POST', body: JSON.stringify(P) });
        x.loftySent = today(); e.loftyId = r.leadId || e.loftyId; sent++;
        const st = e.status, lt = e.lastTouch; /* being sent to Lofty isn't a touch: the seller stays New for your own reach-out */
        logAct('expired', e.id, 'handoff', '', 'Sent to Lofty with the tag ' + GOALS_LOFTY_TAG + ' (starts the G1 seller emails)' + ((r.steps || []).length ? ' · ' + r.steps.join(' · ') : ''));
        e.status = st; e.lastTouch = lt;
      } catch (err) { x.loftyTries = (x.loftyTries || 0) + 1; x.loftyErr = String(err && err.message || err).slice(0, 200); }
    }
    save();
  } finally { goalsLoftyBusy = false; }
  return sent;
}
function goalsTodaySection() {
  setTimeout(() => pullGoals(false), 0);
  const open = (S.intake || []).filter(x => !x.done);
  if (!open.length) return '';
  return `<h2 id="goalspage">New sellers: goals page and expireds</h2><ul class="rows">${open.map(x => { const e = byId('expireds', x.expId) || {}; return `<li class="row sev-3"><div class="row-main"><div class="row-t">${esc(e.owner || 'Seller')} · ${esc(e.address || '')}</div><div class="row-s">${x.mls ? `Expired listing${e.mailAddr ? ' · mail to ' + esc(e.mailAddr) : ''}. Send a letter or knock. ${okPhones('expired', e).length ? 'Clear to call.' : 'Call once they raise a hand.'}` : `${esc(SITUATIONS[x.situation] || 'Seller')}${x.timeline ? ' · ' + esc(x.timeline) : ''} · ${x.consent ? 'Agreed to calls and texts ' + esc(niceDate(x.at.slice(0, 10))) + '. Your assistant isn\'t set up yet, so call them yourself.' : '<b>Reach out yourself.</b> They didn\'t agree to assistant calls or texts.'}`}${x.goal ? '<br>Goal: ' + esc(x.goal) : ''}</div></div><div class="row-act">${e.id ? `<a class="btn sm" href="#/expireds" data-act="goals-open" data-id="${e.id}">Open</a>` : ''}<button class="btn sm pri" data-act="goals-done" data-id="${x.id}">Done</button></div></li>`; }).join('')}</ul>`;
}
document.addEventListener('click', ev => {
  const a = ev.target.closest('[data-act="goals-done"]'); if (!a) return;
  ev.preventDefault(); ev.stopPropagation();
  const x = (S.intake || []).find(i => i.id === a.dataset.id); if (!x) return;
  x.done = true; x.doneAt = today(); save(); toast('Marked done'); rerender();
}, true);

/* Check for new sellers when the Expireds tab opens too, not only on Today */
if (typeof views !== 'undefined' && views.expireds) { const _expView = views.expireds; views.expireds = (main) => { setTimeout(() => pullGoals(false), 0); return _expView(main); }; }
