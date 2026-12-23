/* ============================================================
   Handing a hand-raise to Lofty, and making sure it isn't dropped.
   "Send to Lofty" finds (or creates) the lead in Lofty, adds the journey
   tags (which start the matching Smart Plan if its auto-apply is keyed to
   them), sets the timeframes and lead type, leaves a note with the context,
   and puts a follow-up call task with a deadline on your Lofty calendar.
   After that Porchside watches: if the task isn't done and nobody has
   talked to them by the deadline, or a hot lead goes quiet, it comes back
   on Today.
   ============================================================ */
const HANDOFF_RULES = {
  '0-3': { dueDays: 0, quiet: 7, task: 'Call today and aim to book an appointment within 7 days' },
  '3-6': { dueDays: 2, quiet: 14, task: 'Call within 48 hours and offer a consult' },
  '6-12': { dueDays: 30, quiet: 45, task: 'Monthly check-in call' },
  '12+': { dueDays: 90, quiet: 120, task: 'Check in; Lofty is nurturing them' }
};
const HOT = t => t === '0-3' || t === '3-6';
const LOFTY_TF = { '0-3': '1-3', '3-6': '3-6', '6-12': '6-12', '12+': '12+' };
Object.assign(ACT_KINDS, { handoff: 'Sent to Lofty' }); NOT_TOUCH.add('handoff');

function handoffPaths(c) { return c.paths || (c.path ? [c.path] : []); }
function handoffPlans(c) { return handoffPaths(c).map(p => routeFor(p, c.timeline, c.units)[1]).filter(Boolean); }
function handoffNote(c) {
  const hr = S.acts.filter(a => a.tid === c.id && a.kind === 'handraise').sort((a, b) => (b.at || '').localeCompare(a.at || '') || (b.ts || 0) - (a.ts || 0))[0];
  const yrs = c.purchaseDate && !String(c.purchaseDate).startsWith('--') ? Math.floor(daysBetween(c.purchaseDate, today()) / 365) : null;
  return [
    `Hand-raise from my sphere (Porchside), ${niceDate(c.handoffAt || today())}`,
    `${handoffPaths(c).map(p => PATHS[p]).join(' + ')}, ${TIMELINES[c.timeline] || ''}`,
    hr && hr.note ? 'What they said: ' + hr.note : '',
    `Relationship: ${c.tier ? c.tier + ' tier' : 'no tier'}${c.source ? ', ' + c.source : ''}${c.pastClient ? ', past client' : ''}${yrs != null && yrs >= 0 ? `, owned their home ${yrs} yr${yrs === 1 ? '' : 's'}` : ''}`,
    c.notes ? 'Notes: ' + String(c.notes).slice(0, 400) : '',
    'Next move: ' + (NEXT_MOVE[c.timeline] || '')
  ].filter(Boolean).join('\n');
}
function handoffPayload(c) {
  const paths = handoffPaths(c), tf = LOFTY_TF[c.timeline] || '';
  const types = new Set(paths.map(p => ({ seller: 1, buyer: 2, investor: 6 })[p]).filter(Boolean));
  if (c.homeowner === true) types.add(8);
  const rule = HANDOFF_RULES[c.timeline] || HANDOFF_RULES['3-6'];
  const due = addDays(today(), rule.dueDays);
  return {
    contact: { first: c.first || '', last: c.last || '', emails: [c.email].filter(Boolean), phones: [c.phone].filter(Boolean), loftyId: c.loftyId || '' },
    tags: [...new Set([...loftyTags(c).filter(t => t.toLowerCase() !== 'nurture-paused'), 'Porchside-Handoff'])],
    leadTypes: [...types],
    sellingTimeFrame: paths.includes('seller') ? tf : '',
    buyingTimeFrame: paths.some(p => p === 'buyer' || p === 'investor') ? tf : '',
    note: handoffNote(c),
    task: { type: 'Call', content: `Porchside hand-raise: ${paths.map(p => PATHS[p]).join(' + ')}, ${TIMELINES[c.timeline] || ''}. ${rule.task}.`, endAt: due + 'T18:00:00' + tzOffset(due), timeZoneCode: 'America/Detroit' },
    due
  };
}
function tzOffset(d) { const m = -new Date(d + 'T12:00:00').getTimezoneOffset(); const s = m < 0 ? '-' : '+'; const a = Math.abs(m); return s + String(Math.floor(a / 60)).padStart(2, '0') + ':' + String(a % 60).padStart(2, '0'); }

/* Preview, then send */
async function handoffFlow(id) {
  const c = byId('contacts', id); if (!c) return;
  if (!relayOn()) { toast('Connect Lofty in Settings first'); return; }
  const P = handoffPayload(c);
  const m = modal(`<h2>Send ${esc(fullName(c))} to Lofty</h2><p class="muted small" id="ho-look">Looking them up in Lofty…</p>`, { wide: true });
  let look; try { look = await relayFetch('/api/handoff', { method: 'POST', body: JSON.stringify({ ...P, dry: true }) }); }
  catch (e) { m.innerHTML = `<h2>Couldn't reach Lofty</h2><p>${esc(e.message)}</p><div class="mf"><button class="btn" data-x>Close</button></div>`; m.querySelector('[data-x]').onclick = closeModal; return; }
  if (!$('#modal')) return;
  const plans = handoffPlans(c);
  m.innerHTML = `<h2>Send ${esc(fullName(c))} to Lofty</h2>
  <ul class="steps-list">
    <li><b>${look.lead ? `Update their Lofty lead` : 'Create a new lead in Lofty'}</b><div class="small muted">${look.lead ? `Found by ${look.lead.how === 'linked' ? 'the link Porchside already has' : look.lead.how}. Nothing on it is removed.` : `Nobody in Lofty has ${c.email || c.phone ? 'their ' + [c.email && 'email', c.phone && 'phone'].filter(Boolean).join(' or ') : 'a matching email or phone'}. ${!c.email && !c.phone ? 'Add a phone or email first so Lofty can reach them.' : ''}`}</div></li>
    <li><b>Tag them for the right journey</b><div class="inline" style="margin-top:4px">${P.tags.map(t => `<span class="tag">${esc(t)}</span>`).join('')}</div>${plans.length ? `<div class="small muted" style="margin-top:4px">These start ${plans.map(p => `<b>${esc(p)}</b>`).join(' and ')} if that Smart Plan's auto-apply is set to these tags in Lofty.</div>` : ''}</li>
    <li><b>Set lead type and timeframe</b><div class="small muted">${P.leadTypes.map(t => ({ 1: 'Seller', 2: 'Buyer', 6: 'Investor', 8: 'Homeowner' })[t]).join(', ')}${P.sellingTimeFrame ? ' · selling ' + esc(P.sellingTimeFrame) + ' months' : ''}${P.buyingTimeFrame ? ' · buying ' + esc(P.buyingTimeFrame) + ' months' : ''}</div></li>
    <li><b>Leave a note</b><pre class="script small" style="white-space:pre-wrap;margin-top:4px">${esc(P.note)}</pre></li>
    <li><b>Put a call task on your Lofty calendar</b><div class="small muted">Due ${niceDate(P.due)}: ${esc(P.task.content)}</div></li>
  </ul>
  <p class="small muted">After that, Porchside watches for the follow-up. If the task isn't done and nobody has talked to them by ${niceDate(P.due)}, they come back on Today.</p>
  <div class="mf"><button class="btn ghost" data-x>Cancel</button><button class="btn pri" data-y ${!look.lead && !c.email && !c.phone ? 'disabled' : ''}>Send to Lofty</button></div>`;
  m.querySelector('[data-x]').onclick = closeModal;
  m.querySelector('[data-y]').onclick = async e => {
    e.target.disabled = true; e.target.textContent = 'Sending…';
    let r; try { r = await relayFetch('/api/handoff', { method: 'POST', body: JSON.stringify(P) }); }
    catch (err) { e.target.disabled = false; e.target.textContent = 'Try again'; toast("Lofty didn't take it: " + err.message); return; }
    c.loftyId = r.leadId || c.loftyId; c.handoff = 'sent'; c.handoffSent = today(); c.handoffDue = P.due; c.loftyTaskId = r.taskId || ''; c.handoffTaskDone = false;
    delete c.handoffSnooze;
    if (S.loftyLeadMap && c.loftyId) S.loftyLeadMap[c.loftyId] = c.id;
    S.acts.unshift({ id: uid(), at: today(), ts: Date.now(), type: 'contact', tid: c.id, kind: 'handoff', outcome: '', note: (r.steps || []).join(' · ') + (r.taskError ? ' · Task not set: ' + r.taskError : '') + (r.noteError ? ' · Note not added: ' + r.noteError : '') });
    save(); closeModal();
    toast(r.taskError ? `${fullName(c)} is in Lofty, but the task didn't set. Add one in Lofty.` : `${fullName(c)} is in Lofty with a task due ${niceDate(P.due)}`);
    rerender(); if (typeof reopenDetail === 'function') reopenDetail();
  };
}

/* ---------- the watch ---------- */
/* A real follow-up after the hand-off: you or Lofty talked to them, or a manual/logged touch.
   For hot leads, automated drip emails don't count. */
function handoffTouches(c) {
  return S.acts.filter(a => a.type === 'contact' && a.tid === c.id && a.at >= (c.handoffSent || '9999') && !NOT_TOUCH.has(a.kind) && a.kind !== 'lopen' && !(HOT(c.timeline) && /\(automated\)/.test(a.note || '')));
}
function handoffState(c) {
  if (c.handoff !== 'sent') return null;
  const rule = HANDOFF_RULES[c.timeline] || HANDOFF_RULES['3-6'];
  const t = handoffTouches(c), last = t.map(a => a.at).sort().pop() || '';
  const talked = t.some(a => ['conv', 'appt', 'attended', 'seller', 'buyer', 'investor'].includes(a.outcome));
  const appt = t.some(a => a.outcome === 'appt') || S.deals.some(d => d.srcType === 'contact' && d.srcId === c.id && d.created >= c.handoffSent);
  const followed = c.handoffTaskDone || talked || (!HOT(c.timeline) && t.length > 0);
  const since = last || c.handoffSent;
  if (c.handoffSnooze && c.handoffSnooze > today()) return { ok: true, why: 'Snoozed until ' + niceDate(c.handoffSnooze), last };
  if (appt) return { ok: true, why: 'Appointment set', last, appt: true };
  if (!followed && today() > (c.handoffDue || c.handoffSent)) return { ok: false, why: `No follow-up yet; the task was due ${niceDate(c.handoffDue)}`, last, sev: 'sev-3' };
  if (followed && daysBetween(since, today()) > rule.quiet) return { ok: false, why: `Gone quiet: last touch ${ago(since)}`, last, sev: 'sev-2' };
  return { ok: true, why: followed ? `Followed up${last ? ', last touch ' + ago(last) : ''}` : `Task due ${niceDate(c.handoffDue)}`, last };
}
function handoffWatchSection() {
  const sent = S.contacts.filter(c => c.handoff === 'sent');
  const slip = sent.map(c => ({ c, s: handoffState(c) })).filter(o => o.s && !o.s.ok);
  if (!slip.length) return sent.length ? `<p class="small muted" style="margin:-4px 0 14px">${sent.length} hand-raise${sent.length === 1 ? ' is' : 's are'} in Lofty and on track.</p>` : '';
  return `<h2 id="slipping">Slipping in Lofty</h2><ul class="rows">${slip.map(({ c, s }) => `<li class="row ${s.sev}"><span class="tier ${tierCls(c.tier)}">${c.tier || '—'}</span><div class="row-main"><div class="row-t"><button class="namelink" data-act="open-contact" data-id="${c.id}">${esc(fullName(c))}</button> · ${handoffPaths(c).map(p => PATHS[p]).join(' + ')}, ${esc(TIMELINES[c.timeline] || '')}</div><div class="row-s">${esc(s.why)}. Sent to Lofty ${niceDate(c.handoffSent)}.</div></div><div class="row-act">${c.phone ? `<a class="btn sm pri" href="${telHref(c.phone)}" data-act="open-log" data-type="contact" data-id="${c.id}" data-kind="call">Call</a>` : ''}<button class="btn sm" data-act="ho-snooze" data-id="${c.id}">Snooze a week</button><button class="btn sm ghost" data-act="ho-close" data-id="${c.id}" title="Stop watching this hand-raise">Done watching</button></div></li>`).join('')}</ul>`;
}

/* Ask Lofty which follow-up tasks are finished (every 30 minutes at most) */
let hoChecked = 0;
async function checkHandoffTasks(force) {
  if (!relayOn() || (!force && Date.now() - hoChecked < 30 * 60 * 1000)) return;
  const open = S.contacts.filter(c => c.handoff === 'sent' && c.loftyTaskId && !c.handoffTaskDone); hoChecked = Date.now();
  if (!open.length) return;
  let changed = false;
  for (let i = 0; i < open.length; i += 25) {
    try {
      const r = await relayFetch('/api/handoff?tasks=' + open.slice(i, i + 25).map(c => c.loftyTaskId).join(','));
      for (const t of r.tasks || []) { const c = open.find(x => x.loftyTaskId === t.id); if (c && t.done) { c.handoffTaskDone = true; changed = true; } }
    } catch (e) { return; }
  }
  if (changed) { save(); rerender(); }
}

document.addEventListener('click', e => {
  const a = e.target.closest('[data-act="send-lofty"],[data-act="ho-snooze"],[data-act="ho-close"]'); if (!a) return;
  e.preventDefault(); e.stopPropagation();
  const c = byId('contacts', a.dataset.id); if (!c) return;
  if (a.dataset.act === 'send-lofty') handoffFlow(c.id);
  if (a.dataset.act === 'ho-snooze') { c.handoffSnooze = addDays(today(), 7); save(); toast(`${fullName(c)} snoozed for a week`); rerender(); }
  if (a.dataset.act === 'ho-close') confirmBox(`Stop watching ${esc(fullName(c))}'s hand-raise? They stay in Lofty; Porchside just stops checking on the follow-up.`, 'Done watching', () => { c.handoff = 'done'; c.handoffDone = today(); save(); rerender(); });
}, true);
