/* ============================================================
   Voice call notes.
   You say a quick recap after your calls. A helper works out who each one
   was and leaves one row per call in the table call_notes. When Porchside
   opens, a sure match goes straight into that person's History as a call,
   a text or a meeting, dated the day it happened. An unsure one waits on
   Today until you tap the right person. The id is fixed per row, so the
   same note never lands twice and an old tab can't wipe it. If you already
   logged that call with a tap, the note joins it.
   ============================================================ */
let cnRows = [], cnAt = 0, cnBusy = false;
const CN_KINDS = ['call', 'text', 'meeting', 'f2f'], CN_OUT = ['conv', 'appt', 'vm', 'noans', 'bad', 'sent'];
const cnText = r => String(r.note || '') + (r.next_step ? `${r.note ? ' ' : ''}Next: ${r.next_step}${r.next_on ? ' (' + niceDate(r.next_on) + ')' : ''}.` : '');
function cnPull(force) {
  if (cnBusy || typeof sb === 'undefined' || !sb || typeof me === 'undefined' || !me || !S || S.sample) return Promise.resolve();
  if (!force && Date.now() - cnAt < 2 * 60 * 1000) return Promise.resolve();
  cnBusy = true;
  return sb.from('call_notes').select('id, target_type, target_id, maybe_ids, heard_name, happened_on, kind, outcome, note, next_step, next_on, status').neq('status', 'removed').order('created_at', { ascending: false }).limit(300)
    .then(({ data, error }) => {
      if (error || !data) return;
      const had = JSON.stringify(cnRows); cnRows = data; let n = 0;
      data.forEach(r => { if (r.target_id && cnApply(r)) n++; });
      if (n) { save(); toast(n === 1 ? 'Call note added' : n + ' call notes added'); }
      if (route === 'today' && (n || had !== JSON.stringify(data)) && !document.getElementById('modal')) rerender();
    })
    .catch(() => {})
    .finally(() => { cnAt = Date.now(); cnBusy = false; });
}
function cnApply(r) {
  const type = r.target_type === 'expired' ? 'expired' : 'contact', t = target(type, r.target_id), id = 'cn-' + r.id;
  if (!t || S.acts.some(a => a.id === id || a.cn === id)) return false;
  const day = String(r.happened_on).slice(0, 10), kind = CN_KINDS.includes(r.kind) ? r.kind : 'call', outcome = CN_OUT.includes(r.outcome) ? r.outcome : 'conv';
  const tapped = S.acts.find(a => a.type === type && a.tid === t.id && a.at === day && a.kind === kind && !a.cn && !a.note && a.src !== 'lofty');
  if (tapped && tapped.outcome === outcome) { tapped.note = cnText(r); tapped.cn = id; return true; }
  const before = t.lastTouch || '';
  const a = logAct(type, t.id, kind, outcome, cnText(r));
  a.id = id; a.at = day; a.src = 'voice'; t.lastTouch = before > day ? before : day;
  S.acts.sort((x, y) => String(y.at).localeCompare(String(x.at)) || (y.ts || 0) - (x.ts || 0)); bumpRhythm();
  return true;
}
async function cnSet(id, patch) {
  const r = cnRows.find(x => String(x.id) === String(id)); if (!r) return;
  Object.assign(r, patch); if (r.target_id) cnApply(r); save(); rerender();
  let res = null; try { res = await sb.from('call_notes').update(patch).eq('id', r.id); } catch (e) { res = { error: e }; }
  if (res && res.error) toast('Saved here, but not to your account. Check your connection');
}
function cnTodaySection() {
  setTimeout(() => cnPull(false), 0);
  const ask = cnRows.filter(r => !r.target_id && r.status === 'open');
  const due = cnRows.filter(r => r.target_id && r.next_step && r.status === 'open' && target(r.target_type, r.target_id) && (!r.next_on || r.next_on <= today()));
  return (ask.length ? `<h2 id="cnask">Who was this call with?</h2><ul class="rows">${ask.map(r => `<li class="row"><div class="row-main"><div class="row-t">You said "${esc(r.heard_name)}"</div><div class="row-s">${esc(cnText(r)) || esc(OUTCOMES[r.outcome] || '')}</div></div><div class="row-act">${(Array.isArray(r.maybe_ids) ? r.maybe_ids : []).filter(i => byId('contacts', i)).map(i => `<button class="btn sm" data-act="cn-pick" data-id="${esc(r.id)}" data-cid="${esc(i)}">${esc(fullName(byId('contacts', i)))}</button>`).join('')}<button class="btn sm ghost" data-act="cn-drop" data-id="${esc(r.id)}">None of these</button></div></li>`).join('')}</ul>` : '')
    + (due.length ? `<h2 id="cndue">Follow-ups from your calls</h2><ul class="rows">${due.map(r => `<li class="row"><div class="row-main"><div class="row-t"><button class="namelink" data-act="${r.target_type === 'expired' ? 'open-expired' : 'open-contact'}" data-id="${esc(r.target_id)}">${esc(targetName(r.target_type, r.target_id))}</button>: ${esc(r.next_step)}</div><div class="row-s">${r.next_on ? 'Due ' + niceDate(r.next_on) + ' · ' : ''}${esc(r.note)}</div></div><div class="row-act"><button class="btn sm pri" data-act="cn-done" data-id="${esc(r.id)}">Done</button></div></li>`).join('')}</ul>` : '');
}
document.addEventListener('click', e => {
  const a = e.target.closest('[data-act="cn-pick"],[data-act="cn-done"],[data-act="cn-drop"]'); if (!a) return;
  e.preventDefault(); e.stopPropagation(); const id = a.dataset.id;
  if (a.dataset.act === 'cn-pick') cnSet(id, { target_type: 'contact', target_id: a.dataset.cid });
  else if (a.dataset.act === 'cn-drop') { cnSet(id, { status: 'removed' }); cnRows = cnRows.filter(r => String(r.id) !== String(id)); rerender(); }
  else cnSet(id, { status: 'done' });
}, true);
