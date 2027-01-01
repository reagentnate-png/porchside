/* ============================================================
   Plans that run themselves.
   A touch plan marked "Runs itself" (the SOI warm-up) is carried by mailed
   letters and by Lofty's emails and texts, so its steps don't show up as
   tasks. You hear about someone on it only when they raise a hand: they
   write, text or call back, ask for something, or book time with you.
   Nobody disappears quietly: people the plan has no way to reach yet (no
   address, email or phone) stay on one line on Today until you add one.
   ============================================================ */
const REPLY_KINDS = new Set(['lappt', 'lrequest', 'consultbook']);
const isReply = a => REPLY_KINDS.has(a.kind) || (a.src === 'lofty' && a.outcome === 'conv' && / you \(Lofty\)/.test(a.note || ''));
/* The sphere warm-up runs itself unless it's been switched off by hand */
const runsItself = p => !!p && (p.auto === undefined ? /^SOI warm-up\b/i.test(p.name || '') : !!p.auto);
const autoEnrolls = () => S.enroll.filter(en => en.type === 'contact' && en.status === 'active' && runsItself(byId('plans', en.planId)) && byId('contacts', en.tid));
const canReach = c => !!(String(c.address || '').trim() || String(c.email || '').trim() || allPhones(c).length);

const _dueSteps = dueSteps;
dueSteps = function () { return _dueSteps().filter(d => !runsItself(d.plan)); };

/* One row per person who replied since they started the plan, newest first */
function planReplies() {
  const since = new Map(); for (const en of autoEnrolls()) { const s = en.began || en.start; if (!since.has(en.tid) || s < since.get(en.tid)) since.set(en.tid, s); }
  const done = S.replyDone || {}, out = new Map();
  for (const a of S.acts) {
    if (a.type !== 'contact' || !since.has(a.tid) || done[a.id] || a.at < since.get(a.tid) || !isReply(a)) continue;
    const r = out.get(a.tid); if (r) r.ids.push(a.id); else out.set(a.tid, { c: byId('contacts', a.tid), a, ids: [a.id] });
  }
  return [...out.values()];
}
function repliesSection() {
  const R = planReplies(), lost = [...new Map(autoEnrolls().map(en => byId('contacts', en.tid)).filter(c => !canReach(c)).map(c => [c.id, c])).values()];
  if (!R.length && !lost.length) return '';
  return `${R.length ? `<h2 id="replies">They got back to you</h2><ul class="rows">${R.slice(0, 20).map(({ c, a, ids }) => `<li class="row sev-3"><span class="tier ${tierCls(c.tier)}">${esc(c.tier || '—')}</span><div class="row-main"><div class="row-t"><button class="namelink" data-act="open-contact" data-id="${c.id}">${esc(fullName(c))}</button></div><div class="row-s">${esc(ACT_KINDS[a.kind] || a.kind)}${a.note ? ': ' + esc(a.note) : ''} · ${niceDate(a.at)}</div></div><div class="row-act">${actionBtns('contact', c.id, c.phone)}<button class="btn sm ghost" data-act="reply-done" data-ids="${ids.join(',')}">Done</button></div></li>`).join('')}</ul>` : ''}
  ${lost.length ? `<p class="small muted" id="unreached">Your warm-up can't reach ${lost.length} ${lost.length === 1 ? 'person' : 'people'} yet. Add an address, email or phone: ${lost.slice(0, 6).map(c => `<button class="linkb" data-act="open-contact" data-id="${c.id}">${esc(fullName(c))}</button>`).join(', ')}${lost.length > 6 ? ` and ${lost.length - 6} more` : ''}.</p>` : ''}`;
}
/* Shown with the other signs of life, near the top of Today */
const _wakesSection = wakesSection;
wakesSection = function () { return repliesSection() + _wakesSection(); };

const _planBuilder = planBuilder;
planBuilder = function (main, p) {
  _planBuilder(main, p); if (p.audience === 'expired') return;
  const pad = main.querySelector('.pad'); if (!pad) return;
  const l = document.createElement('label'); l.className = 'chip-check';
  l.innerHTML = `<input type="checkbox" data-auto-plan="${p.id}"${runsItself(p) ? ' checked' : ''}><span>Runs itself: show me a person only when they reply or book</span>`;
  pad.insertBefore(l, pad.children[1] || null);
};
document.addEventListener('change', e => {
  const x = e.target.closest && e.target.closest('[data-auto-plan]'); if (!x) return;
  const p = byId('plans', x.dataset.autoPlan); if (!p) return;
  p.auto = x.checked; save(); toast(x.checked ? 'This plan runs itself now' : 'Steps show up as tasks again');
});
document.addEventListener('click', e => {
  const a = e.target.closest('[data-act="reply-done"]'); if (!a) return;
  e.preventDefault(); e.stopPropagation();
  S.replyDone = S.replyDone || {}; a.dataset.ids.split(',').forEach(id => { S.replyDone[id] = today(); });
  save(); rerender();
}, true);
