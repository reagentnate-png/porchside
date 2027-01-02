/* ============================================================
   Mail queue: letters waiting to go out, in the order they will go.
   You read a group of letters and approve it once. Approved letters go
   out by themselves, in order, while the month's budget and the wallet
   have money, and only while "Send automatically" is on. Your server does
   the sending; this page shows what it will do and holds your switches.
   The rules between the markers are the same words as in the mailer.
   ============================================================ */
/* mail-queue rules: start */
const QUEUE_DATED = { birthday: 1, anniversary: 1 };
function queuePlan(pieces, m) {
  /* pieces: {id, group, prio, good, send, at, price}; m: {today, soon, wallet, month, spent: {group: $}} */
  const out = [], open = [];
  for (const p of pieces) {
    const why = p.good && p.good < m.today ? (QUEUE_DATED[p.group] ? 'late' : 'recheck') : p.send && p.send > m.soon ? 'early' : '';
    if (why) out.push({ ...p, state: why }); else open.push(p);
  }
  const by = (a, b) => a.prio - b.prio || String(a.at).localeCompare(String(b.at)) || String(a.id).localeCompare(String(b.id));
  const first = open.filter(p => p.prio === 0).sort(by), dated = open.filter(p => p.prio !== 0 && QUEUE_DATED[p.group]).sort((a, b) => String(a.good || '9').localeCompare(String(b.good || '9')) || by(a, b));
  const line = [...first, ...dated], spent = { ...m.spent }, kinds = {};
  for (const p of line) spent[p.group] = (spent[p.group] || 0) + p.price;
  for (const p of open.filter(p => p.prio !== 0 && !QUEUE_DATED[p.group]).sort(by)) (kinds[p.group] = kinds[p.group] || []).push(p);
  /* The kind that has had the least money this month goes next, so no one kind uses it all. */
  for (let g; (g = Object.keys(kinds).filter(k => kinds[k].length).sort((a, b) => (spent[a] || 0) - (spent[b] || 0) || a.localeCompare(b))[0]);) { const p = kinds[g].shift(); spent[g] = (spent[g] || 0) + p.price; line.push(p); }
  let wallet = m.wallet, month = m.month, stop = '';
  const going = line.map(p => { if (!stop) { if (p.price > month + 1e-6) stop = 'month'; else if (p.price > wallet + 1e-6) stop = 'wallet'; } if (!stop) { wallet -= p.price; month -= p.price; } return { ...p, state: stop || 'go' }; });
  return [...going, ...out];
}
/* mail-queue rules: end */
let mq = null, mqBusy = false, mqErr = '', mqAt = 0;
const mqMoney = n => (n < 0 ? '-' : '') + '$' + Math.abs(Math.round(n * 100) / 100).toFixed(2);
const mqKind = { expired: 'Expired owners', soi: 'Sphere', warmup: 'Sphere warm-up', birthday: 'Birthdays', anniversary: 'Home anniversaries', fsbo: 'For sale by owner' };
const mqName = g => mqKind[g] || String(g || 'Other').replace(/^./, c => c.toUpperCase());
const mqDay = v => v ? new Date(v).toLocaleDateString('en-CA', { timeZone: 'America/Detroit' }) : '';
/* One piece of mail can cover several homes: one entry per envelope */
function mqPieces(rows) {
  const by = {};
  for (const r of rows) { const k = r.piece_id || r.id, p = by[k] = by[k] || { ...r, id: k, rows: [], prio: 9 }; p.rows.push(r); p.prio = Math.min(p.prio, r.prio == null ? 5 : r.prio); for (const d of ['good_until', 'send_on', 'created_at']) if (r[d] && (!p[d] || r[d] < p[d])) p[d] = r[d]; if (r.kind && (!p.kind || r.kind < p.kind)) p.kind = r.kind; if (['sending', 'mailed', 'returned'].includes(r.status)) p.status = r.status; }
  return Object.values(by);
}
function mqView(d, day = today()) {
  const s = d.settings || { auto_on: false, month_cap: 250, price_letter: 1.219, price_postcard: 0.902 }, month = day.slice(0, 7) + '-01', price = p => Number(p.kind === 'postcard' ? s.price_postcard : s.price_letter);
  const all = mqPieces(d.letters), gone = all.filter(p => p.status === 'sending' || (['mailed', 'returned'].includes(p.status) && p.provider === 'PostGrid')), cost = p => p.status === 'sending' ? price(p) : p.rows.reduce((t, r) => t + Number(r.cost || 0), 0);
  const spent = {}; let used = 0, ever = 0; for (const p of gone) { const c = cost(p); ever += c; if (p.status === 'sending' || p.rows.some(r => r.mailed_on && r.mailed_on >= month)) { used += c; spent[p.mail_group] = (spent[p.mail_group] || 0) + c; } }
  const outside = d.funds.filter(f => Number(f.amount) < 0 && mqDay(f.created_at) >= month).reduce((t, f) => t - Number(f.amount), 0);
  const wallet = d.funds.reduce((t, f) => t + Number(f.amount), 0) - ever, cap = Number(s.month_cap), m = { today: day, soon: addDays(day, 7), wallet, month: cap - outside - used, spent };
  const shape = p => ({ ...p, group: p.mail_group, good: p.good_until || '', send: p.send_on || '', at: p.created_at, price: price(p) });
  const ready = {}; for (const p of all) if (p.status === 'ready' && p.piece_id && p.recipient) (ready[p.batch] = ready[p.batch] || []).push(shape(p));
  return { s, cap, wallet, spentMonth: outside + used, left: m.month, line: queuePlan(all.filter(p => p.status === 'approved').map(shape), m), ready, held: all.filter(p => p.status === 'held'), sending: all.filter(p => p.status === 'sending') };
}
async function mqLoad() {
  if (mqBusy || typeof sb === 'undefined' || !sb || typeof me === 'undefined' || !me) return; mqBusy = true;
  try {
    const [l, s, f] = await Promise.all([sb.from('mail_letters').select('*').order('created_at', { ascending: false }).limit(5000), sb.from('mail_settings').select('*'), sb.from('mail_funds').select('*')]);
    if (l.error || s.error || f.error) mqErr = 'Could not load your letters. Try again in a minute.'; else { mqErr = ''; mq = { letters: l.data || [], settings: (s.data || [])[0] || null, funds: f.data || [] }; }
  } catch (e) { mqErr = 'Could not load your letters. Check your connection.'; }
  mqAt = Date.now(); mqBusy = false; if (route === 'mailqueue' && !$('#modal')) rerender();
}
async function mqDo(fn, args, said) {
  try { const { error } = await sb.rpc(fn, args); if (error) { toast(error.message || 'That did not save'); await mqLoad(); return false; } } catch (e) { toast('That did not save. Check your connection.'); return false; }
  toast(said); await mqLoad(); return true;
}
ICONS.mailqueue = '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="M3 7l9 7 9-7"/>'; SHORT.mailqueue = 'Mail';
/* Only for the account whose server does the mailing */
const _mqCounts = navCounts;
navCounts = function () {
  if (isAdmin() && !NAV.some(n => n[0] === 'mailqueue')) { NAV.splice(NAV.findIndex(n => n[0] === 'goals'), 0, ['mailqueue', 'Mail queue']); NAV_GROUPS.find(g => g[0] === 'Marketing')[1].push('mailqueue'); if (location.hash === '#/mailqueue') setTimeout(() => { readHash(); rerender(); }, 0); }
  return _mqCounts.apply(this, arguments);
};
const mqState = (p, i, v) => ({ go: v.s.auto_on ? (i ? 'Goes at the next send' : 'Goes next') : 'Ready when you turn sending on', wallet: 'Waits for money in the wallet', month: 'Waits for next month or a bigger budget', recheck: 'Listing needs a new MLS check first', late: 'Too late to arrive on time', early: 'Goes the week of ' + niceDate(p.send || today()) }[p.state]);
function mqRow(p, i, v) {
  const r = p.recipient || {};
  return `<li class="row">${sico('mailer')}<div class="row-main"><div class="row-t">${i + 1}. ${esc(r.name || p.owner_name)} <span class="tag">${esc(mqName(p.group))}</span></div><div class="row-s">${esc(mqState(p, i, v))}${p.good && !['recheck', 'late'].includes(p.state) ? ' · good through ' + niceDate(p.good) : ''}</div></div><div class="row-act"><button class="btn sm ghost" data-act="mq-read" data-id="${esc(p.id)}">Read</button>${p.prio ? `<button class="btn sm" data-act="mq-first" data-id="${esc(p.id)}">Move up</button>` : `<button class="btn sm" data-act="mq-normal" data-id="${esc(p.id)}">Undo move</button>`}<button class="btn sm ghost" data-act="mq-off" data-id="${esc(p.id)}">Take out</button></div></li>`;
}
/* The words come from what is actually printed, not from a label */
const mqWords = p => { const v = p.vars || {}, l = ['greeting', 'p1', 'p2', 'p3', 'closing'].map(k => v[k]).filter(Boolean); return l.length ? l.join('\n\n') : p.letter || ''; };
const mqLetter = p => { const r = p.recipient || {}; return `<article class="card" style="margin-bottom:12px"><div class="inline"><b class="grow" style="flex:1">${esc(r.name || p.owner_name)}</b><span class="tag">${p.kind === 'postcard' ? 'Postcard' : 'Letter'}</span>${['ready', 'approved'].includes(p.status) ? `<button class="btn sm ghost" data-act="mq-off" data-id="${esc(p.id)}">Take out</button>` : ''}</div><div class="small muted">${esc(p.mail_to)}</div>${p.property ? `<div class="small muted">About ${esc([...new Set(p.rows.map(x => x.property))].join(' and '))}</div>` : ''}<div style="white-space:pre-wrap;margin-top:10px">${esc(mqWords(p))}</div></article>`; };
const mqTotal = list => Math.ceil(list.reduce((t, p) => t + p.price, 0) * 100 - 1e-6) / 100;
views.mailqueue = (main) => {
  if (!mq && !mqErr || mq && Date.now() - mqAt > 60000) setTimeout(mqLoad, 0);
  const head = `<div class="head"><div><div class="eyebrow">Mail queue</div><h1>Letters waiting to go out</h1><p class="lede">Read and approve letters once. They go out in order as your budget and wallet allow.</p></div></div>`;
  if (!mq) { main.innerHTML = `<div class="pad">${head}<div class="card">${esc(mqErr || (typeof me === 'undefined' || !me ? 'Sign in to see your mail queue.' : 'Loading your letters'))}</div></div>`; return; }
  const v = mqView(mq), go = v.line.filter(p => p.state === 'go'), need = v.line.filter(p => ['wallet', 'month'].includes(p.state)), sum = mqTotal(need), groups = Object.entries(v.ready), stale = v.line.filter(p => p.state === 'recheck').length;
  main.innerHTML = `<div class="pad">${head}${mqErr ? `<div class="callout warn">${esc(mqErr)}</div>` : ''}
  <div class="card"><div class="inline"><div class="grow" style="flex:1"><b>${v.s.auto_on ? 'Sending is on' : 'Sending is off'}</b><div class="small muted">${v.s.auto_on ? 'Approved letters go out within the hour without another press.' : 'Nothing goes out. Approved letters wait here.'}</div></div><button class="btn ${v.s.auto_on ? '' : 'pri'}" data-act="mq-auto">${v.s.auto_on ? 'Turn off' : 'Turn on'}</button></div>
  <div class="inline" style="margin-top:12px"><div class="grow" style="flex:1"><b>About ${mqMoney(Math.max(0, v.wallet))} in the wallet</b><div class="small muted">Counted from what you add here, since PostGrid doesn't share its balance.</div></div><button class="btn sm" data-act="mq-funds">I added money</button></div>
  <div class="inline" style="margin-top:12px"><div class="grow" style="flex:1"><b>${mqMoney(v.spentMonth)} of ${mqMoney(v.cap)} used this month</b><div class="small muted">Starts over on the 1st.</div></div><button class="btn sm" data-act="mq-cap">Change budget</button></div></div>
  ${need.length ? `<div class="callout warn">${need.length} approved ${need.length === 1 ? 'letter waits' : 'letters wait'} for money: ${mqMoney(sum)} more sends ${need.length === 1 ? 'it' : 'them all'}.</div>` : ''}${stale ? `<div class="callout warn">${stale} ${stale === 1 ? 'listing needs' : 'listings need'} a new MLS check before ${stale === 1 ? 'its letter goes' : 'their letters go'}.</div>` : ''}
  ${groups.length ? `<h2>Read and approve</h2><ul class="rows">${groups.map(([b, l]) => `<li class="row">${sico('mailer')}<div class="row-main"><div class="row-t">${esc(mqName(l[0].group))}: ${l.length} ${l.length === 1 ? 'piece' : 'pieces'}</div><div class="row-s">${mqMoney(mqTotal(l))} in all · ${esc(b)}</div></div><div class="row-act"><button class="btn sm pri" data-act="mq-open" data-id="${esc(b)}">Read them</button></div></li>`).join('')}</ul>` : ''}
  <h2>In line</h2>${v.sending.length ? `<p class="small muted">${v.sending.length} being sent now.</p>` : ''}${v.line.length ? `<p class="small muted" style="margin:-4px 0 8px">Birthdays and anniversaries go first. After that, each kind takes a turn, starting with the one that got the least money this month. ${go.length} fit${go.length === 1 ? 's' : ''} your money today.</p><ul class="rows">${v.line.map((p, i) => mqRow(p, i, v)).join('')}</ul>` : '<div class="card">Nothing approved is waiting.</div>'}
  ${v.held.length ? `<details style="margin-top:16px"><summary>${v.held.length} taken out or refused</summary><ul class="rows">${v.held.slice(0, 200).map(p => `<li class="row"><div class="row-main"><div class="row-t">${esc(p.owner_name)}</div><div class="row-s">${esc(p.held_why || 'Held')}${p.property ? ' · ' + esc(p.property) : ''}</div></div>${p.held_why === 'You took it out' && p.piece_id ? `<div class="row-act"><button class="btn sm" data-act="mq-back" data-id="${esc(p.id)}">Put back</button></div>` : ''}</li>`).join('')}</ul></details>` : ''}</div>`;
};
function mqOpen(b, top = 0) {
  const l = mqView(mq).ready[b]; if (!l) { closeModal(); return; }
  modal(`<h2>${l.length} ${l.length === 1 ? 'piece' : 'pieces'}, ${mqMoney(mqTotal(l))}</h2><p class="muted">This is every word that goes out. Take out any you don't want.</p><div id="mq-list" style="max-height:60vh;overflow:auto">${l.map(mqLetter).join('')}</div><div class="mf"><button class="btn ghost" data-act="mq-skip" data-id="${esc(b)}" data-n="${l.length}">Don't send any</button><button class="btn" data-act="mq-close">Not now</button><button class="btn pri" data-act="mq-yes" data-id="${esc(b)}" data-n="${l.length}" data-t="${mqTotal(l)}">Approve ${l.length} for ${mqMoney(mqTotal(l))}</button></div>`, { wide: true }); $('#mq-list').scrollTop = top;
}
function mqAsk(title, note, label, value, done) {
  const b = modal(`<h2>${title}</h2><p class="muted">${note}</p><label>${label}<input id="mq-n" inputmode="decimal" value="${esc(value)}"></label><div class="mf"><button class="btn" data-act="mq-close">Cancel</button><button class="btn pri" data-y>Save</button></div>`);
  b.querySelector('[data-y]').onclick = () => { const n = Number(String($('#mq-n').value).replace(/[$,\s]/g, '')); if (!Number.isFinite(n) || $('#mq-n').value.trim() === '' || Math.abs(n) > 5000) { toast('Type an amount like 50'); return; } done(Math.round(n * 100) / 100); };
}
document.addEventListener('click', async ev => {
  const b = ev.target.closest('[data-act^="mq-"]'); if (!b || b.disabled) return; ev.preventDefault(); ev.stopPropagation();
  const act = b.dataset.act, id = b.dataset.id; if (act === 'mq-close') return closeModal(); if (!mq) return; const v = mqView(mq);
  if (act === 'mq-open') return mqOpen(id);
  if (act === 'mq-read') { const p = v.line.find(x => x.id === id); if (p) modal(`<div style="max-height:70vh;overflow:auto">${mqLetter(p)}</div><div class="mf"><button class="btn" data-act="mq-close">Close</button></div>`, { wide: true }); return; }
  if (act === 'mq-yes') { b.disabled = true; if (await mqDo('mail_queue_approve', { p_batch: id, p_pieces: Number(b.dataset.n), p_total: Number(b.dataset.t) }, 'Approved. They are in line.')) closeModal(); else mqOpen(id); return; }
  if (act === 'mq-off') { const inBox = !!b.closest('#modal'), top = ($('#mq-list') || {}).scrollTop || 0, batch = (mq.letters.find(x => (x.piece_id || x.id) === id && x.status === 'ready') || {}).batch; b.disabled = true; await mqDo('mail_queue_change', { p_piece: id, p_do: 'off' }, 'Taken out'); if (inBox) { if (batch) mqOpen(batch, top); else closeModal(); } return; }
  if (act === 'mq-skip') return confirmBox(`None of these ${b.dataset.n} will be mailed. You can put any of them back later, under the list of letters taken out.`, "Don't send them", () => mqDo('mail_queue_skip', { p_batch: id }, 'Taken out. None of them will mail.'));
  if (act === 'mq-back') { b.disabled = true; await mqDo('mail_queue_change', { p_piece: id, p_do: 'back' }, 'Back with the letters to approve'); return; }
  if (act === 'mq-first' || act === 'mq-normal') { b.disabled = true; await mqDo('mail_queue_change', { p_piece: id, p_do: act.slice(3) }, act === 'mq-first' ? 'Moved to the front' : 'Back in its usual spot'); return; }
  if (act === 'mq-funds') return mqAsk('Money you added', 'Type what you just added in PostGrid. If the wallet shows less than this page does, type a minus amount to match it.', 'Amount', '', async n => { if (!n) { toast('Type an amount like 50'); return; } if (await mqDo('mail_queue_funds', { p_amount: n }, 'Wallet updated')) closeModal(); });
  if (act === 'mq-cap') return mqAsk('Monthly mail budget', 'Letters stop for the month when this is used up.', 'Dollars a month', String(v.cap), async n => { if (n < 0) { toast('Type an amount like 250'); return; } if (await mqDo('mail_queue_settings', { p_auto: null, p_cap: n }, 'Budget saved')) closeModal(); });
  if (act === 'mq-auto') {
    if (v.s.auto_on) { await mqDo('mail_queue_settings', { p_auto: false, p_cap: null }, 'Sending is off'); return; }
    return confirmBox(`Every letter you approve will be ordered and paid from your PostGrid wallet without another press, up to ${mqMoney(v.cap)} a month. You can turn this off any time.`, 'Turn on sending', () => mqDo('mail_queue_settings', { p_auto: true, p_cap: null }, 'Sending is on'));
  }
}, true);
