/* ============================================================
   Pausing check-ins. A paused contact stays in the sphere but nothing is
   due for them (calls, videos, social, pop-bys, coffee, plan steps,
   birthday and anniversary reminders) until there's a sign of life:
   Lofty activity, an appointment or stage change, or a logged conversation.
   ============================================================ */
const PAUSE_REASONS = ['Accounts inactive', 'Not responding', 'Moved away', 'Asked for space', 'Not a fit right now'];

function pauseContact(c, reason) {
  c.paused = { since: today(), reason: reason || '' };
  S.acts.unshift({ id: uid(), at: today(), ts: Date.now(), type: 'contact', tid: c.id, kind: 'paused', outcome: '', note: reason ? 'Check-ins paused: ' + reason : 'Check-ins paused' });
  bumpRhythm(); save();
}
/* Bring someone back; `why` says what woke them. Shown on Today so you can reach out while it's fresh. */
function wakeContact(c, why, quiet) {
  if (!c || !c.paused) return false;
  const was = c.paused; delete c.paused;
  S.acts.unshift({ id: uid(), at: today(), ts: Date.now(), type: 'contact', tid: c.id, kind: 'resumed', outcome: '', note: 'Check-ins resumed' + (why ? ': ' + why : '') });
  if (!quiet) {
    S.wakes = S.wakes || [];
    S.wakes.unshift({ id: uid(), cid: c.id, at: today(), why: why || '', pausedSince: was.since, reason: was.reason || '' });
    S.wakes = S.wakes.slice(0, 60);
  }
  bumpRhythm(); return true;
}
Object.assign(ACT_KINDS, { paused: 'Check-ins paused', resumed: 'Check-ins resumed' });
NOT_TOUCH.add('paused'); NOT_TOUCH.add('resumed');

function pauseForm(id) {
  const c = byId('contacts', id); if (!c) return;
  const b = modal(`<h2>Pause check-ins for ${esc(fullName(c))}?</h2>
  <p class="muted">They stay in your sphere, but nothing comes due for them until they show signs of life. Saving a home, searching or asking for something in Lofty, an appointment or stage change, or a conversation you log brings them back automatically.</p>
  <div class="chips" style="margin:10px 0">${PAUSE_REASONS.map((r, i) => `<label class="chip-check"><input type="radio" name="pr" value="${esc(r)}"${i === 0 ? ' checked' : ''}><span>${esc(r)}</span></label>`).join('')}</div>
  <label class="f"><span>Or describe it (optional)</span><input id="pr-other" placeholder="e.g. Instagram and Facebook inactive since 2023"></label>
  <div class="mf"><button class="btn" data-x>Cancel</button><button class="btn pri" data-y>Pause check-ins</button></div>`);
  b.querySelector('[data-x]').onclick = closeModal;
  b.querySelector('[data-y]').onclick = () => {
    const other = b.querySelector('#pr-other').value.trim(); const pick = (b.querySelector('input[name=pr]:checked') || {}).value;
    pauseContact(c, other || pick); closeModal();
    toast(`${fullName(c)} paused. You'll hear when there's a sign of life.`);
    rerender(); if (typeof reopenDetail === 'function') reopenDetail();
  };
}

/* Today: people who came back */
function wakesSection() {
  const w = (S.wakes || []).filter(x => !x.done).map(x => ({ x, c: byId('contacts', x.cid) })).filter(o => o.c);
  if (!w.length) return '';
  return `<h2 id="wakes">Back from pause</h2><ul class="rows">${w.slice(0, 10).map(({ x, c }) => `<li class="row sev-2"><span class="tier ${tierCls(c.tier)}">${c.tier || '—'}</span><div class="row-main"><div class="row-t"><button class="namelink" data-act="open-contact" data-id="${c.id}">${esc(fullName(c))}</button></div><div class="row-s">${esc(x.why || 'Signs of life')} · paused since ${niceDate(x.pausedSince)}${x.reason ? ' (' + esc(x.reason) + ')' : ''}. Reach out while it's fresh.</div></div><div class="row-act"><button class="btn sm" data-act="open-contact" data-id="${c.id}">Open</button><button class="btn sm ghost" data-act="wake-done" data-id="${x.id}">Got it</button></div></li>`).join('')}</ul>`;
}

document.addEventListener('click', e => {
  const a = e.target.closest('[data-act="pause-contact"],[data-act="resume-contact"],[data-act="wake-done"]'); if (!a) return;
  e.preventDefault(); e.stopPropagation();
  if (a.dataset.act === 'pause-contact') pauseForm(a.dataset.id);
  if (a.dataset.act === 'resume-contact') { const c = byId('contacts', a.dataset.id); if (wakeContact(c, 'Resumed by you', true)) { save(); toast(`${fullName(c)} is back on your rhythm`); rerender(); if (typeof reopenDetail === 'function') reopenDetail(); } }
  if (a.dataset.act === 'wake-done') { const x = (S.wakes || []).find(y => y.id === a.dataset.id); if (x) x.done = true; save(); rerender(); }
}, true);
