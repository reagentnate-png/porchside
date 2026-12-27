/* ============================================================
   Referral partners: an agent (or other pro) you'd rather build a
   referral relationship with than nurture as sphere.
   "Mark as referral partner" tags them Referral Partner, which takes them
   out of your sphere count, the 30-minute block and the Lofty SOI tags,
   and stops any touch plan they're on (like the SOI warm-up).
   Their card, details and history stay as they are.
   ============================================================ */
Object.assign(ACT_KINDS, { partner: 'Marked as referral partner', unpartner: 'Moved back to sphere' }); NOT_TOUCH.add('partner'); NOT_TOUCH.add('unpartner');
const tagList = c => String(c.tags || '').split(',').map(t => t.trim()).filter(Boolean);
function markPartner(c) {
  const t = tagList(c).filter(x => !/^(referral|vendor) partner$/i.test(x)); t.push('Referral Partner'); c.tags = t.join(', ');
  let stopped = 0;
  for (const en of S.enroll) if (en.type === 'contact' && en.tid === c.id && en.status === 'active') { en.status = 'stopped'; en.stoppedAt = today(); stopped++; }
  logAct('contact', c.id, 'partner', '', stopped ? `Touch plan stopped (${stopped})` : '');
  save(); return stopped;
}
function unmarkPartner(c) {
  c.tags = tagList(c).filter(x => !/^(referral|vendor) partner$/i.test(x)).join(', ');
  logAct('contact', c.id, 'unpartner', '', '');
  save();
}
document.addEventListener('click', e => {
  const a = e.target.closest('[data-act="mark-partner"]'); if (!a) return;
  e.preventDefault(); e.stopPropagation();
  const c = byId('contacts', a.dataset.id); if (!c) return;
  if (isPartner(c)) { unmarkPartner(c); toast(`${fullName(c)} is back in your sphere. Start a touch plan on their card if you want one.`); }
  else { const n = markPartner(c); toast(`${fullName(c)} is now a referral partner${n ? ', and their touch plan is stopped' : ''}`); }
  rerender(); if (typeof reopenDetail === 'function') reopenDetail();
}, true);
