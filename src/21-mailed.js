/* ============================================================
   Letters mailed for you.
   Your assistant mails a batch through your print-and-mail account after
   you say yes to the batch and its cost, then leaves one row per home in
   the table mail_letters. This puts each mailed letter on the owner's
   card and ticks off the plan's "Send a letter" step, dated the day it was
   mailed, so nobody gets the same letter twice. Later steps (door knock,
   follow-up letter) count from that day. A letter that comes back
   undeliverable is flagged on the card. Porchside itself mails nothing.
   ============================================================ */
Object.assign(ACT_KINDS, { mailback: 'Letter came back' }); NOT_TOUCH.add('mailback');
let mailedAt = 0, mailedBusy = false;
const mailDay = v => /^\d{4}-\d{2}-\d{2}/.test(String(v || '')) ? String(v).slice(0, 10) : today();
/* Put one row on the owner it belongs to. Returns true when something changed. */
function applyMailed(r) {
  const log = S.mailLog = S.mailLog || {};
  if (log[r.id] === r.status) return false;
  const e = S.expireds.find(x => (r.mls_number && x.mls === r.mls_number) || (r.exp_id && x.id === r.exp_id));
  if (!e) return false;
  const day = mailDay(r.mailed_on), what = `${r.letter || 'Letter'} mailed${r.provider ? ' through ' + r.provider : ''}`;
  if (!log[r.id]) {
    const was = e.lastTouch;
    const en = S.enroll.find(x => x.tid === e.id && x.type === 'expired' && x.status === 'active' && (() => { const p = byId('plans', x.planId); const st = p && p.steps[x.next || 0]; return st && st.kind === 'mailer'; })());
    let a;
    if (en) {
      const p = byId('plans', en.planId), st = p.steps[en.next || 0];
      a = logAct('expired', e.id, 'mailer', 'sent', `Plan: ${p.name} · ${st.title} · ${what}`);
      en.start = addDays(day, -(st.day || 0)); en.next = (en.next || 0) + 1; if (en.next >= p.steps.length) en.status = 'done';
    } else a = logAct('expired', e.id, 'mailer', 'sent', what);
    a.at = day; e.lastTouch = was && was > day ? was : day;
    const row = (S.intake || []).find(x => x.expId === e.id && !x.done && x.mls); if (row) { row.done = true; row.doneAt = today(); }
  }
  if (r.status === 'returned') { e.mailBack = today(); logAct('expired', e.id, 'mailback', '', 'The letter came back undeliverable. Check the mailing address before the next one.'); }
  log[r.id] = r.status;
  return true;
}
async function pullMailed(force) {
  if (mailedBusy || typeof sb === 'undefined' || !sb || typeof me === 'undefined' || !me || !S || S.sample) return;
  if (!force && Date.now() - mailedAt < 5 * 60 * 1000) return;
  mailedBusy = true; mailedAt = Date.now();
  try {
    /* Reads every mailed row each time: the workspace is saved as one record, so an older open tab can
       save over this. mailLog says which rows this workspace already holds. */
    const { data, error } = await sb.from('mail_letters').select('id, exp_id, mls_number, letter, status, provider, mailed_on').in('status', ['mailed', 'returned']).order('mailed_on').limit(5000);
    if (error || !data) return;
    let n = 0; for (const r of data) if (applyMailed(r)) n++;
    if (n) { save(); if (route === 'today' || route === 'expireds') rerender(); }
  } catch (e) { /* try again on the next visit */ }
  finally { mailedBusy = false; }
}
for (const v of ['today', 'expireds']) { const _v = views[v]; views[v] = main => { setTimeout(() => pullMailed(false), 0); return _v(main); }; }
