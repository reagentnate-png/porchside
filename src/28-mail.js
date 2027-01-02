/* ============================================================
   Mail on each person's card.
   Letters and postcards go out through your PostGrid account. PostGrid
   tells your server whenever one moves, and the server keeps one row per
   piece in the table mail_pieces. This puts each piece on the card of the
   person it was written to: one touch, updated as it goes from printing
   to the post office. A piece that comes back stops counting as a touch,
   flags the address and adds one task to fix it. A piece that doesn't
   clearly match one person waits on a short list for you to pick.
   First Class mail has no delivery scan, so nothing here says "delivered".
   ============================================================ */
Object.assign(ACT_KINDS, { mailback: 'Mail came back', mailcancel: 'Mail cancelled' }); NOT_TOUCH.add('mailback'); NOT_TOUCH.add('mailcancel');
let mailPieces = [], mailPullAt = 0, mailPullBusy = false;
const mailNorm = s => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9 ]+/g, ' ').replace(/\s+/g, ' ').trim();
const mailDayOk = v => /^\d{4}-\d{2}-\d{2}/.test(String(v || '')) ? String(v).slice(0, 10) : '';
/* House number plus the first real word of the street, the same whether it's "N Main St" or "North Main Street" */
function mailAddrKey(s) {
  const w = mailNorm(s).split(' '); if (!/^\d+[a-z]?$/.test(w[0] || '')) { const box = mailNorm(s).match(/^p ?o box (\d+)/); return box ? 'box ' + box[1] : ''; }
  const rest = w.slice(1).filter(x => !/^(n|s|e|w|ne|nw|se|sw|north|south|east|west)$/.test(x)); return rest[0] ? w[0] + ' ' + rest[0] : '';
}
/* "Ann, Bo and Cy Lee" is three people named Lee; "Ann Lee and Bo Ray" is two people */
function mailNames(s) {
  const out = []; let last = '';
  for (const p of String(s || '').split(/,|&|\band\b/i).map(mailNorm).filter(Boolean).reverse()) { if (p.includes(' ')) { out.push(p); last = p.split(' ').pop(); } else if (last) out.push(p + ' ' + last); }
  return out;
}
const mailState = r => r.imb_status === 'returned_to_sender' ? 'returned' : r.status === 'cancelled' ? 'cancelled' : r.imb_status === 'out_for_delivery' ? 'out' : r.status === 'completed' ? 'arrived' : r.imb_status === 'entered_mail_stream' || r.status === 'processed_for_delivery' ? 'mailed' : 'printing';
function mailWords(r) {
  const on = mailDayOk(r.imb_on), at = on ? ' ' + niceDate(on) : '', m = mailDayOk(r.mailed_on);
  return { printing: 'Ordered, being printed', mailed: `Mailed${m ? ' ' + niceDate(m) : ''}`, out: `Out for delivery${at}`, arrived: `Mailed${m ? ' ' + niceDate(m) : ''}, should have arrived by now (First Class mail has no delivery scan)`, returned: `Came back to the sender${at}. Check the address before the next one`, cancelled: 'Cancelled before it was mailed' }[mailState(r)];
}
const mailWhat = r => r.description || (r.kind === 'postcard' ? 'Postcard' : 'Letter');
/* Who was it written to? Only a clear answer counts: the same name and nothing that disagrees. */
let mailSent = {}; /* order -> the cards a queued letter was written for */
function mailFind(r) {
  const own = (mailSent[r.order_id] || []).filter(id => target('expired', id)); if (own.length) return { type: 'expired', ids: own };
  const names = mailNames(r.to_name), key = mailAddrKey(r.to_address), people = [], exps = [];
  for (const n of names) {
    const same = S.contacts.filter(c => mailNorm(fullName(c)) === n); if (!same.length) continue;
    const at = same.filter(c => key && mailAddrKey(c.address) === key); if (at.length === 1) { people.push(at[0].id); continue; }
    const had = same.filter(c => mailOpenAct('contact', c.id, r)); if (had.length === 1) { people.push(had[0].id); continue; }
    if (same.length === 1 && !same[0].address) people.push(same[0].id);
  }
  if (people.length) return { type: 'contact', ids: [...new Set(people)] };
  for (const e of S.expireds) { if (!key) break; const own = mailNames(e.owner).concat(mailNorm(e.owner)), to = mailNorm(r.to_name); if (mailAddrKey(e.mailAddr || e.address) === key && (own.includes(to) || names.some(n => own.includes(n)))) exps.push(e.id); }
  /* One owner with several homes gets one letter: it counts on each of them */
  const one = new Set(exps.map(id => mailNorm(target('expired', id).owner))).size === 1;
  return one ? { type: 'expired', ids: exps } : null;
}
/* A letter you logged when you ordered it, waiting for news: the piece updates it instead of adding a second touch */
function mailOpenAct(type, id, r) {
  const day = new Date(r.created_at || Date.now()).toLocaleDateString('en-CA', { timeZone: 'America/Detroit' });
  return S.acts.find(a => a.type === type && a.tid === id && a.kind === 'mailer' && !a.pg && (() => { const n = daysBetween(a.at, mailDayOk(r.mailed_on) || day); return n >= -3 && n <= 21; })());
}
function mailLastTouch(type, id) { const t = target(type, id); if (!t) return; const d = S.acts.filter(a => a.type === type && a.tid === id && !NOT_TOUCH.has(a.kind)).map(a => a.at).sort().pop(); t.lastTouch = d || ''; }
/* Put one piece where it belongs. Returns true when something changed. */
function mailApply(r) {
  const links = S.mailLinks = S.mailLinks || []; let l = links.find(x => x.id === r.order_id); const st = mailState(r), sig = [st, r.imb_on || '', r.mailed_on || ''].join('|');
  if (l && (l.skip || l.sig === sig)) return false;
  if (!l) { const hit = mailFind(r); if (!hit || (st === 'cancelled' && !hit.ids.some(id => mailOpenAct(hit.type, id, r)))) return false; l = { id: r.order_id, type: hit.type, ids: hit.ids, sig: '' }; links.push(l); }
  const first = !l.sig, words = mailWords(r), day = mailDayOk(r.mailed_on);
  for (const id of l.ids) {
    const t = target(l.type, id); if (!t) continue;
    let a = S.acts.find(x => x.pg === r.order_id && x.tid === id);
    if (!a && !first) continue; /* you deleted it: leave it deleted */
    if (!a) {
      a = mailOpenAct(l.type, id, r);
      if (a) a.pgNote = a.note || '';
      else { a = { id: 'mail-' + r.order_id + '-' + id, at: day || today(), ts: Date.now(), type: l.type, tid: id, kind: 'mailer', outcome: 'sent', note: '', src: 'postgrid', pgNote: mailWhat(r) }; S.acts.unshift(a); }
      a.pg = r.order_id;
    }
    a.note = [a.pgNote, words].filter(Boolean).join(' · ');
    a.kind = st === 'returned' ? 'mailback' : st === 'cancelled' ? 'mailcancel' : 'mailer'; a.outcome = a.kind === 'mailer' ? 'sent' : '';
    if (a.kind !== 'mailer') mailLastTouch(l.type, id); else if (!t.lastTouch || t.lastTouch < a.at) t.lastTouch = a.at;
    if (st === 'returned' && !t.mailBack) t.mailBack = { at: mailDayOk(r.imb_on) || today(), address: r.to_address || '', order: r.order_id };
  }
  if (st === 'returned') { const q = S.mailFix = S.mailFix || []; if (!q.some(x => x.id === r.order_id)) q.push({ id: r.order_id, type: l.type, ids: l.ids.slice(), name: r.to_name, address: r.to_address, at: mailDayOk(r.imb_on) || today(), done: false }); }
  l.sig = sig; bumpRhythm(); return true;
}
async function mailPull(force) {
  if (mailPullBusy || typeof sb === 'undefined' || !sb || typeof me === 'undefined' || !me || !S || S.sample) return;
  if (!force && Date.now() - mailPullAt < 5 * 60 * 1000) return;
  mailPullBusy = true; mailPullAt = Date.now();
  try {
    const { data, error } = await sb.from('mail_pieces').select('order_id, kind, status, imb_status, imb_on, to_name, to_address, description, mailed_on, created_at, address_ok').order('created_at', { ascending: false }).limit(2000);
    if (error || !data || !S) return;
    try { const q = await sb.from('mail_letters').select('provider_ref, exp_id').limit(5000); if (!q.error && q.data) { mailSent = {}; for (const x of q.data) if (x.provider_ref && x.exp_id) (mailSent[x.provider_ref] = mailSent[x.provider_ref] || []).push(x.exp_id); } } catch (e) { /* match by name and address instead */ }
    const was = mailOpen().length, had = JSON.stringify(mailPieces); mailPieces = data; let n = 0; for (const r of data.slice().reverse()) if (mailApply(r)) n++;
    if (n) save(); if (route === 'mailqueue' && had !== JSON.stringify(data) && !mailTyping()) rerender(); else if ((n || mailOpen().length !== was) && !mailTyping()) { if (['today', 'mailqueue'].includes(route)) rerender(); if (detailOpen) reopenDetail(); }
  } catch (e) { /* try again on the next visit */ }
  finally { mailPullBusy = false; }
}
mailPull = freshFirst(mailPull);
const mailTyping = () => { const a = document.activeElement; return !!(a && /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName)); };
const mailOpen = () => mailPieces.filter(r => mailState(r) !== 'cancelled' && !(S.mailLinks || []).some(l => l.id === r.order_id));
const mailFixes = () => (S.mailFix || []).filter(x => !x.done && x.ids.some(id => target(x.type, id)));
const mailTargetName = (type, id) => type === 'expired' ? (target(type, id) || {}).owner || (target(type, id) || {}).address || '' : fullName(target(type, id) || {});
function mailTodaySection() {
  setTimeout(() => mailPull(false), 0);
  const fix = mailFixes(), open = mailOpen(); if (!fix.length && !open.length) return '';
  return `${fix.length ? `<h2 id="mailfix">Fix these mailing addresses</h2><ul class="rows">${fix.map(x => `<li class="row sev-2">${sico('mailer')}<div class="row-main"><div class="row-t">${x.ids.filter(id => target(x.type, id)).map(id => `<button class="namelink" data-act="open-${x.type}" data-id="${esc(id)}">${esc(mailTargetName(x.type, id))}</button>`).join(', ')}</div><div class="row-s">Mail to ${esc(x.address)} came back ${niceDate(x.at)}. Get the right address before you mail them again.</div><div class="inline" style="margin-top:6px"><input id="mf-${esc(x.id)}" placeholder="New mailing address" aria-label="New mailing address" style="min-width:220px"><button class="btn sm pri" data-act="mail-fix" data-id="${esc(x.id)}">Save address</button></div></div><div class="row-act"><button class="btn sm ghost" data-act="mail-fix-skip" data-id="${esc(x.id)}">Address is right</button></div></li>`).join('')}</ul>` : ''}
  ${open.length ? `<h2 id="mailwho">Who did these letters go to?</h2><p class="small muted" style="margin:-4px 0 8px">These went out through PostGrid, but the name or address doesn't clearly match one person here. Nothing is logged until you pick.</p><ul class="rows">${open.slice(0, 10).map(r => `<li class="row">${sico('mailer')}<div class="row-main"><div class="row-t">${esc(r.to_name || 'No name')} <span class="muted small">${esc(mailWhat(r))}</span></div><div class="row-s">${esc(r.to_address)} · ${esc(mailWords(r))}</div><div class="inline" style="margin-top:6px"><input id="mw-${esc(r.order_id)}" list="mailpeople" placeholder="Type their name" aria-label="Person this went to" style="min-width:220px"><button class="btn sm pri" data-act="mail-who" data-id="${esc(r.order_id)}">Log it</button></div></div><div class="row-act"><button class="btn sm ghost" data-act="mail-who-skip" data-id="${esc(r.order_id)}">Not in Porchside</button></div></li>`).join('')}</ul>${open.length > 10 ? `<p class="small muted">Showing 10 of ${open.length}.</p>` : ''}<datalist id="mailpeople">${S.contacts.map(c => `<option value="${esc(mailLabel(c))}">`).join('')}</datalist>` : ''}`;
}
const mailLabel = c => fullName(c) + (S.contacts.filter(x => fullName(x) === fullName(c)).length > 1 ? ' (' + (c.address || c.email || c.phone || c.id) + ')' : '');
function mailCardHtml(c) {
  setTimeout(() => mailPull(false), 0); const b = c.mailBack; if (!b) return '';
  return `<div class="callout warn" style="margin-bottom:12px"><b>Mail came back ${niceDate(b.at)}</b><div class="small muted">Sent to ${esc(b.address)}. Get the right address before you mail them again.</div></div>`;
}
function mailFixDone(x, addr) {
  for (const id of x.ids) { const t = target(x.type, id); if (!t) continue; if (addr) { t[x.type === 'expired' ? 'mailAddr' : 'address'] = addr; if (x.type === 'contact') delete t.addrSrc; } delete t.mailBack; if (addr) logAct(x.type, id, 'note', '', 'New mailing address after returned mail: ' + addr); }
  x.done = true; x.doneAt = today(); save(); toast(addr ? 'Address saved' : 'Cleared'); rerender(); reopenDetail();
}
{ const _today = enrichTodaySection, _card = enrichCardHtml;
  enrichTodaySection = () => mailTodaySection() + _today(); enrichCardHtml = c => mailCardHtml(c) + _card(c);
  const _exp = expCardHtml; expCardHtml = e => mailCardHtml(e) + _exp(e); }
document.addEventListener('click', ev => {
  const b = ev.target.closest('[data-act="mail-fix"],[data-act="mail-fix-skip"],[data-act="mail-who"],[data-act="mail-who-skip"]'); if (!b) return;
  ev.preventDefault(); ev.stopPropagation(); const id = b.dataset.id, act = b.dataset.act, box = document.getElementById((act.startsWith('mail-fix') ? 'mf-' : 'mw-') + id), v = box ? box.value.trim() : '';
  if (act.startsWith('mail-fix')) { const x = (S.mailFix || []).find(y => y.id === id); if (!x) return; if (act === 'mail-fix' && !v) { toast('Type the new address first'); return; }
    if (act === 'mail-fix-skip' && sb && sb.rpc) Promise.resolve(sb.rpc('mail_piece_mark', { p_order: id, p_do: 'ok' })).catch(() => {}); /* so the queue may mail there again */
    mailFixDone(x, act === 'mail-fix' ? v : ''); return; }
  const r = mailPieces.find(x => x.order_id === id); if (!r) return; S.mailLinks = S.mailLinks || [];
  if (act === 'mail-who-skip') { S.mailLinks.push({ id, skip: true }); save(); rerender(); return; }
  const hit = S.contacts.filter(c => mailLabel(c).toLowerCase() === v.toLowerCase()); if (hit.length !== 1) { toast(v ? 'Pick a name from the list' : 'Type their name first'); return; }
  S.mailLinks.push({ id, type: 'contact', ids: [hit[0].id], sig: '' }); if (document.activeElement) document.activeElement.blur(); mailApply(r); save(); toast('Logged on ' + fullName(hit[0]) + "'s card"); rerender();
}, true);
