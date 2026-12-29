/* ============================================================
   Growth tab: lender handoffs and the referrals lenders send back,
   the review engine, past-client equity reviews, cost per closing by
   lead source, and a "most likely to move" score for the sphere.
   Porchside never sends anything: every message is a draft you copy
   or open in your own Messages or mail.
   ============================================================ */
NAV.splice(NAV.findIndex(n => n[0] === 'goals'), 0, ['growth', 'Growth']);
Object.assign(ACT_KINDS, { lender: 'Lender handoff', equity: 'Equity review sent', reviewask: 'Asked for a review' });
NOT_TOUCH.add('lender');
const G = () => { S.growth = S.growth || {}; const g = S.growth; g.lenders = g.lenders || []; g.costs = g.costs || []; g.reviewGoal = g.reviewGoal || 500; if (g.reviewCount == null) g.reviewCount = 0; if (g.appreciation == null) g.appreciation = 4; if (g.reviewLink == null) g.reviewLink = ''; return g; };
const LENDER_ST = { sent: 'Sent to lender', talked: 'Lender talked to them', preapproved: 'Pre-approved', shopping: 'House hunting', contract: 'Under contract', closed: 'Closed', stalled: 'Stalled', lost: 'Not moving forward' };
const lenderName = id => { const l = G().lenders.find(x => x.id === id); return l ? l.name + (l.company ? ' (' + l.company + ')' : '') : 'a lender'; };
const draftBtns = (text, phone, email, subject) => `<button class="btn sm" data-act="g-copy" data-text="${esc(text)}">Copy</button>${phone ? `<a class="btn sm" href="${smsHref(phone, text)}">Open in Messages</a>` : ''}${email ? `<a class="btn sm" href="mailto:${esc(email)}?subject=${encodeURIComponent(subject || '')}&body=${encodeURIComponent(text)}">Open in mail</a>` : ''}`;
const DAY = 864e5;
const handoffStale = h => h && !['closed', 'lost'].includes(h.status) && daysBetween(h.updatedAt || h.sentAt, today()) >= 14;

/* ---------- lender handoffs (buyers you send) and referrals in (deals they send) ---------- */
function lenderBlockHtml(c) {
  const g = G(), h = c.lenderHandoff;
  const opts = g.lenders.map(l => `<option value="${l.id}"${h && h.lenderId === l.id ? ' selected' : ''}>${esc(l.name)}${l.company ? ' · ' + esc(l.company) : ''}</option>`).join('');
  const ref = c.referredBy || {};
  return `<h3>Lender and referrals</h3>
  ${h ? `<div class="callout${handoffStale(h) ? ' warn' : ''}" style="margin-bottom:8px"><b>With ${esc(lenderName(h.lenderId))}: ${esc(LENDER_ST[handoffStale(h) && h.status !== 'stalled' ? 'stalled' : h.status] || h.status)}</b><div class="small muted">Sent ${niceDate(h.sentAt)} · last update ${niceDate(h.updatedAt || h.sentAt)}${handoffStale(h) ? ' · no update in 2 weeks: check in with the lender' : ''}</div>
   <div class="inline" style="margin-top:6px"><select data-act-change="lender-status" data-id="${c.id}" aria-label="Lender status">${Object.entries(LENDER_ST).map(([k, v]) => `<option value="${k}"${h.status === k ? ' selected' : ''}>${v}</option>`).join('')}</select><button class="btn sm ghost" data-act="lender-clear" data-id="${c.id}">Remove handoff</button></div></div>` : ''}
  ${g.lenders.length ? `<div class="inline small"><span class="muted">${h ? 'Send to a different lender:' : 'Send to a lender:'}</span><select id="lpick-${c.id}" aria-label="Lender"><option value="">Pick a lender…</option>${opts}</select><button class="btn sm" data-act="lender-send" data-id="${c.id}">Log the handoff</button></div>` : '<p class="small muted">Add your lender partners on the Growth tab to track handoffs.</p>'}
  <div class="inline small" style="margin-top:8px"><span class="muted">Referred to you by:</span><input list="refsrc" data-act-change="ref-by" data-id="${c.id}" value="${esc(ref.name || '')}" placeholder="Lender, agent or client" style="min-width:200px"><datalist id="refsrc">${g.lenders.map(l => `<option>${esc(l.name)}</option>`).join('')}</datalist></div>`;
}
function lenderIntro(c, l) {
  return `Hi ${(l.name || '').split(' ')[0]}, I'm sending you ${fullName(c)}${allPhones(c)[0] ? ' (' + allPhones(c)[0] + ')' : ''}${c.email ? ', ' + c.email : ''}. They're getting ready to buy and could use your help with a pre-approval. Can you reach out this week and let me know how it goes?`;
}
document.addEventListener('change', e => {
  const el = e.target.closest('[data-act-change]'); if (!el) return; const c = byId('contacts', el.dataset.id); if (!c) return;
  if (el.dataset.actChange === 'lender-status' && c.lenderHandoff) { c.lenderHandoff.status = el.value; c.lenderHandoff.updatedAt = today(); S.acts.unshift({ id: uid(), at: today(), ts: Date.now(), type: 'contact', tid: c.id, kind: 'lender', outcome: '', note: lenderName(c.lenderHandoff.lenderId) + ': ' + LENDER_ST[el.value] }); save(); toast('Updated'); reopenDetail(); rerender(); }
  if (el.dataset.actChange === 'ref-by') {
    const name = el.value.trim(); const l = G().lenders.find(x => x.name.toLowerCase() === name.toLowerCase());
    if (!name) delete c.referredBy; else { c.referredBy = { name, lenderId: l ? l.id : '', at: (c.referredBy && c.referredBy.at) || today() }; if (!c.source) c.source = l ? 'Lender referral' : 'Referral'; }
    save(); toast('Saved'); reopenDetail();
  }
});

/* ---------- review engine ---------- */
function reviewRows() {
  const t = today();
  return S.deals.filter(d => isClosed(d)).map(d => { const c = d.srcType === 'contact' ? byId('contacts', d.srcId) : null; return { d, c }; })
    .filter(({ d }) => !(d.review && d.review.left))
    .map(x => ({ ...x, due: !x.d.review ? 'ask' : daysBetween(x.d.review.askedAt, t) >= 7 && !x.d.review.nudged ? 'nudge' : '' }));
}
function reviewText(c, nudge) {
  const link = G().reviewLink || '[add your Google review link on the Growth tab]';
  const first = c ? c.first : 'there';
  return nudge ? `Hi ${first}, hope you're settling in! If you have two minutes, a Google review would mean a lot to me: ${link}` : `Hi ${first}, it was a joy helping you with your home. Would you leave me a quick Google review? It helps other families find me: ${link}`;
}
/* ---------- equity reviews ---------- */
function pastClients() {
  const ids = new Set(S.contacts.filter(c => c.pastClient || c.closeDate).map(c => c.id));
  S.deals.filter(d => isClosed(d) && d.srcType === 'contact').forEach(d => ids.add(d.srcId));
  return [...ids].map(id => byId('contacts', id)).filter(c => c && !c.dnc);
}
function equityFor(c) {
  const d = S.deals.filter(x => isClosed(x) && x.srcType === 'contact' && x.srcId === c.id).sort((a, b) => (b.closeDate || '').localeCompare(a.closeDate || ''))[0];
  const price = +(c.salePrice || (d && d.price) || 0); const base = c.closeDate || (d && d.closeDate) || c.purchaseDate;
  const yrs = base ? Math.max(0, (Date.now() - parseD(base)) / (365.25 * DAY)) : 0;
  const est = price ? Math.round(price * Math.pow(1 + G().appreciation / 100, yrs) / 1000) * 1000 : 0;
  const last = S.acts.find(a => a.type === 'contact' && a.tid === c.id && a.kind === 'equity');
  const due = !last || daysBetween(last.at, today()) >= 365;
  return { price, base, yrs, est, last, due };
}
function equityText(c, q) {
  return `Hi ${c.first}, I put together your yearly home check-up. Homes like yours${q.est ? ` have moved to around ${fmtK(q.est)}` : ' have changed in value'} since you bought${q.price ? ` at ${fmtK(q.price)}` : ''}. Want me to send you the full picture, with recent sales near you and what that means for your equity?`;
}

/* ---------- sphere score: who is most likely to buy, sell or refer next ---------- */
function sphereScore(c) {
  let s = 0; const why = [];
  const add = (n, w) => { s += n; why.push(w); };
  const t = today();
  if (c.handoff === 'pending' || (c.handoff && c.handoffAt && daysBetween(c.handoffAt, t) < 180)) add(30, 'raised a hand');
  const recentLife = (c.life || []).filter(ev => daysBetween(ev.at, t) < 365 && LIFE_EVENTS[ev.kind] && LIFE_EVENTS[ev.kind].move);
  if (recentLife.length) add(25, recentLife.map(ev => LIFE_EVENTS[ev.kind].label.toLowerCase()).join(', '));
  if (c.engaged && daysBetween(c.engaged, t) < 30) add(15, 'opened your Lofty emails lately');
  const yrs = c.purchaseDate || c.closeDate ? (Date.now() - parseD(c.closeDate || c.purchaseDate)) / (365.25 * DAY) : null;
  if (yrs != null && yrs >= 5 && yrs < 12) add(12, `owned about ${Math.floor(yrs)} years`);
  if (c.homeowner === false) add(10, 'rents now');
  if (c.pastClient) add(8, 'past client');
  const eq = (c.pastClient || c.closeDate) ? equityFor(c) : null; if (eq && eq.est && eq.price && eq.est - eq.price > 50000) add(10, 'about ' + fmtK(eq.est - eq.price) + ' in new equity');
  const talks = S.acts.filter(a => a.type === 'contact' && a.tid === c.id && ['conv', 'appt'].includes(a.outcome) && daysBetween(a.at, t) < 90).length;
  if (talks) add(Math.min(10, talks * 5), talks + ' conversation' + (talks === 1 ? '' : 's') + ' in 90 days');
  if (c.tier === '1st') add(6, '1st tier');
  if (/referral/i.test(leadSource(c, 'contact'))) add(5, 'came by referral');
  if (typeof isQuiet === 'function' && isQuiet(c)) { s -= 8; why.push('gone quiet'); }
  if (c.dnc || isPartner(c)) s = 0;
  return { score: Math.max(0, Math.min(100, s)), why };
}
function topMovers(n = 8) { return activeSOI().map(c => ({ c, ...sphereScore(c) })).filter(x => x.score >= 15).sort((a, b) => b.score - a.score).slice(0, n); }

/* ---------- cost per closing by lead source ---------- */
function costReport() {
  const yr = String(new Date().getFullYear()), monthsSoFar = new Date().getMonth() + 1; const rows = new Map();
  const get = k => { k = k || 'Unknown'; if (!rows.has(k)) rows.set(k, { cost: 0, closings: 0, gci: 0 }); return rows.get(k); };
  G().costs.forEach(x => { const r = get(x.source); if (x.monthly) { const start = x.start && x.start.startsWith(yr) ? +x.start.slice(5, 7) : 1; r.cost += (+x.amount || 0) * Math.max(0, monthsSoFar - start + 1); } else if (String(x.date || '').startsWith(yr)) r.cost += +x.amount || 0; });
  S.deals.filter(d => isClosed(d) && (d.closeDate || d.updated || '').startsWith(yr)).forEach(d => { const r = get(leadSource(d, 'deal')); r.closings++; r.gci += dealGCI(d); r.cost += +d.cost || 0; });
  return [...rows.entries()].sort((a, b) => (b[1].gci - b[1].cost) - (a[1].gci - a[1].cost));
}

/* ---------- the Growth tab ---------- */
views.growth = (main) => {
  const g = G(); const t = today();
  const handoffs = S.contacts.filter(c => c.lenderHandoff);
  const lenderRows = g.lenders.map(l => { const mine = handoffs.filter(c => c.lenderHandoff.lenderId === l.id); const back = S.contacts.filter(c => c.referredBy && c.referredBy.lenderId === l.id); return { l, open: mine.filter(c => !['closed', 'lost'].includes(c.lenderHandoff.status)).length, closed: mine.filter(c => c.lenderHandoff.status === 'closed').length, stalled: mine.filter(c => handoffStale(c.lenderHandoff) || c.lenderHandoff.status === 'stalled').length, back: back.length, total: mine.length }; });
  const rv = reviewRows(); const reviewsLogged = S.acts.filter(a => a.kind === 'review').length; const reviews = (+g.reviewCount || 0) + reviewsLogged;
  const pcs = pastClients().map(c => ({ c, q: equityFor(c) })); const eqDue = pcs.filter(x => x.q.due);
  const costs = costReport(); const movers = topMovers(10);
  main.innerHTML = `<div class="pad">
  <div class="head"><div><div class="eyebrow">Growth</div><h1>Partners, reviews and what pays</h1><p class="lede">Track every buyer you hand to a lender and every deal a lender sends back, ask every closing for a review, give past clients a yearly equity check-up, and see what each lead source really costs per closing. Porchside drafts every message; you send it.</p></div></div>
  <div class="tiles"><div class="tile ${handoffs.some(c => handoffStale(c.lenderHandoff)) ? 'warn' : ''}"><b>${handoffs.filter(c => !['closed', 'lost'].includes(c.lenderHandoff.status)).length}</b><span>buyers with a lender now</span></div><div class="tile acc"><b>${S.contacts.filter(c => c.referredBy && c.referredBy.lenderId).length}</b><span>deals lenders sent you</span></div><div class="tile ${reviews >= g.reviewGoal ? 'good' : ''}"><b>${reviews}<small style="font-size:1rem;color:var(--muted)"> / ${g.reviewGoal}</small></b><span>Google reviews</span></div><div class="tile ${eqDue.length ? 'acc' : ''}"><b>${eqDue.length}</b><span>equity reviews due</span></div></div>

  <h2>Lender partners</h2>
  <p class="lede" style="margin:-4px 0 10px">Sent is buyers you handed them; sent back is people they referred to you. Anyone with no update in 2 weeks shows as stalled.</p>
  ${lenderRows.length ? `<div class="tablewrap"><table class="tbl"><thead><tr><th>Lender</th><th class="n">With them now</th><th class="n">Stalled</th><th class="n">Closed</th><th class="n">Sent back to you</th><th>Balance</th></tr></thead><tbody>${lenderRows.map(r => `<tr><td><b>${esc(r.l.name)}</b>${r.l.company ? `<div class="small muted">${esc(r.l.company)}</div>` : ''}</td><td class="n">${r.open}</td><td class="n${r.stalled ? ' warn-t' : ''}">${r.stalled}</td><td class="n">${r.closed}</td><td class="n">${r.back}</td><td class="small">${r.total > r.back ? `You've sent ${r.total}, they've sent ${r.back}. Worth asking for referrals back.` : r.back ? 'They send you as much as you send them.' : ''}</td></tr>`).join('')}</tbody></table></div>` : '<p class="empty">No lenders yet.</p>'}
  <details style="margin-top:8px"><summary class="small">Add a lender partner</summary><form id="lform" class="inline" style="margin-top:8px"><input name="name" placeholder="Name" required><input name="company" placeholder="Company"><input name="phone" placeholder="Phone" inputmode="tel"><input name="email" placeholder="Email" type="email"><button class="btn sm pri">Add</button></form></details>
  ${handoffs.length ? `<h3>Buyers with a lender</h3><ul class="rows">${handoffs.sort((a, b) => (handoffStale(b.lenderHandoff) - handoffStale(a.lenderHandoff))).map(c => { const h = c.lenderHandoff; const st = handoffStale(h); return `<li class="row${st ? ' sev-2' : ''}"><div class="row-main"><div class="row-t"><button class="namelink" data-act="open-contact" data-id="${c.id}">${esc(fullName(c))}</button> · ${esc(lenderName(h.lenderId))}</div><div class="row-s">${esc(LENDER_ST[h.status])} · updated ${niceDate(h.updatedAt || h.sentAt)}${st ? ' · <span class="warn-t">no update in 2 weeks</span>' : ''}</div></div>${st ? `<div class="row-act">${(() => { const l = g.lenders.find(x => x.id === h.lenderId) || {}; return draftBtns(`Hi ${(l.name || '').split(' ')[0]}, checking in on ${fullName(c)}. Where do things stand with their pre-approval?`, l.phone, l.email, 'Checking in: ' + fullName(c)); })()}</div>` : ''}</li>`; }).join('')}</ul>` : ''}

  <h2>Review engine</h2>
  <p class="lede" style="margin:-4px 0 10px">Every closed deal gets a review ask, then one friendly nudge a week later. Mark it once they've posted.</p>
  <div class="inline small" style="margin-bottom:10px"><label class="f" style="margin:0"><span>Your Google review link</span><input data-g="reviewLink" value="${esc(g.reviewLink)}" placeholder="https://g.page/r/…" style="min-width:280px"></label><label class="f" style="margin:0"><span>Reviews you have now</span><input data-g="reviewCount" type="number" value="${+g.reviewCount || 0}" style="width:90px"></label><label class="f" style="margin:0"><span>Goal</span><input data-g="reviewGoal" type="number" value="${g.reviewGoal}" style="width:90px"></label></div>
  <div class="progress acc"><i style="width:${clamp(reviews / g.reviewGoal * 100, 0, 100)}%"></i></div>
  ${rv.length ? `<ul class="rows" style="margin-top:10px">${rv.map(({ d, c, due }) => { const ph = c && allPhones(c)[0]; return `<li class="row${due ? ' sev-2' : ''}"><div class="row-main"><div class="row-t">${c ? `<button class="namelink" data-act="open-contact" data-id="${c.id}">${esc(fullName(c))}</button>` : esc(d.name)}</div><div class="row-s">Closed ${d.closeDate ? niceDate(d.closeDate) : ''} · ${d.review ? 'asked ' + niceDate(d.review.askedAt) + (d.review.nudged ? ', nudged' : '') : 'not asked yet'}</div></div><div class="row-act">${due ? draftBtns(reviewText(c, due === 'nudge'), ph, c && c.email, 'A quick favor') + `<button class="btn sm pri" data-act="rv-asked" data-id="${d.id}">${due === 'nudge' ? 'I nudged them' : 'I asked them'}</button>` : ''}<button class="btn sm" data-act="rv-left" data-id="${d.id}">They left one</button></div></li>`; }).join('')}</ul>` : '<p class="empty" style="margin-top:10px">No closed deals waiting on a review.</p>'}

  <h2>Past client equity reviews</h2>
  <p class="lede" style="margin:-4px 0 10px">Once a year, each past client gets a home value check-up. The estimate grows their sale price by ${g.appreciation}% a year (<label class="small">change it <input data-g="appreciation" type="number" step="0.5" value="${g.appreciation}" style="width:60px">%</label>); check recent sales before you send.</p>
  ${pcs.length ? `<ul class="rows">${pcs.sort((a, b) => b.q.due - a.q.due).map(({ c, q }) => `<li class="row${q.due ? ' sev-2' : ''}"><div class="row-main"><div class="row-t"><button class="namelink" data-act="open-contact" data-id="${c.id}">${esc(fullName(c))}</button></div><div class="row-s">${q.price ? `Bought at ${fmtK(q.price)}` : `<span class="warn-t">No sale price on file</span> <input class="sm" data-act-sale="${c.id}" placeholder="Sale price" inputmode="numeric" style="width:110px">`}${q.est ? ` · about ${fmtK(q.est)} now` : ''}${q.base ? ` · closed ${niceDate(q.base)}` : ''} · ${q.last ? 'last review ' + niceDate(q.last.at) : 'never reviewed'}</div></div><div class="row-act">${q.due ? draftBtns(equityText(c, q), allPhones(c)[0], c.email, 'Your yearly home check-up') + `<button class="btn sm pri" data-act="eq-sent" data-id="${c.id}">I sent it</button>` : '<span class="small muted">Done this year</span>'}</div></li>`).join('')}</ul>` : '<p class="empty">No past clients marked yet. Mark someone a past client by adding their closing date on their card.</p>'}

  <h2>Most likely to move next</h2>
  <p class="lede" style="margin:-4px 0 10px">Scored from hand-raises, life events, Lofty email opens, years in the home, renting, equity, recent conversations, tier and source.</p>
  ${movers.length ? `<ul class="rows">${movers.map(x => `<li class="row"><span class="score ${scoreCls(x.score)}">${x.score}</span><div class="row-main"><div class="row-t"><button class="namelink" data-act="open-contact" data-id="${x.c.id}">${esc(fullName(x.c))}</button></div><div class="row-s">${esc(x.why.join(' · '))}</div></div></li>`).join('')}</ul>` : '<p class="empty">No strong signals yet. Life events, hand-raises and purchase dates feed this.</p>'}

  <h2>Cost per closing by lead source</h2>
  <p class="lede" style="margin:-4px 0 10px">Add what each source costs you (Lofty, mailers, ads, gifts, referral fees). Monthly costs count every month this year. Deal costs from each deal add in too.</p>
  <div class="tablewrap"><table class="tbl"><thead><tr><th>Lead source</th><th class="n">Spent this year</th><th class="n">Closings</th><th class="n">GCI</th><th class="n">Cost per closing</th><th class="n">Kept after costs</th></tr></thead><tbody>${costs.length ? costs.map(([k, r]) => `<tr><td><b>${esc(k)}</b></td><td class="n">${fmt$(r.cost)}</td><td class="n">${r.closings}</td><td class="n">${fmtK(r.gci)}</td><td class="n">${r.closings ? fmt$(r.cost / r.closings) : r.cost ? '<span class="warn-t">no closings yet</span>' : ''}</td><td class="n ${r.gci - r.cost < 0 ? 'crit-t' : 'good-t'}">${fmtK(r.gci - r.cost)}</td></tr>`).join('') : '<tr><td colspan="6" class="muted">No costs or closings yet.</td></tr>'}</tbody></table></div>
  <form id="cform" class="inline" style="margin-top:10px">${sourceList()}<input name="source" list="leadsrcs" placeholder="Lead source" required><input name="amount" placeholder="Amount" inputmode="decimal" required style="width:100px"><input name="note" placeholder="What it was (e.g. Lofty plan)"><label class="small"><input type="checkbox" name="monthly"> Every month</label><input type="date" name="date" value="${t}"><button class="btn sm pri">Add cost</button></form>
  ${g.costs.length ? `<ul class="rows" style="margin-top:8px">${g.costs.map(x => `<li class="row"><div class="row-main"><div class="row-t">${esc(x.source)} · ${fmt$(x.amount)}${x.monthly ? ' a month' : ''}</div><div class="row-s">${esc(x.note || '')} · ${x.monthly ? 'from ' + niceDate(x.start) : niceDate(x.date)}</div></div><div class="row-act"><button class="btn sm ghost" data-act="cost-del" data-id="${x.id}">Remove</button></div></li>`).join('')}</ul>` : ''}
  </div>`;
  $('#lform').onsubmit = e => { e.preventDefault(); const f = Object.fromEntries(new FormData(e.target)); g.lenders.push({ id: uid(), name: f.name.trim(), company: f.company.trim(), phone: normPhone(f.phone), email: f.email.trim() }); save(); toast('Lender added'); rerender(); };
  $('#cform').onsubmit = e => { e.preventDefault(); const f = Object.fromEntries(new FormData(e.target)); g.costs.push({ id: uid(), source: f.source.trim(), amount: +String(f.amount).replace(/[^\d.]/g, '') || 0, note: f.note.trim(), monthly: !!f.monthly, date: f.date || t, start: f.date || t }); save(); toast('Cost added'); rerender(); };
  $$('[data-g]', main).forEach(i => i.onchange = () => { const k = i.dataset.g; g[k] = i.type === 'number' ? (+i.value || 0) : i.value.trim(); save(); toast('Saved'); rerender(); });
  $$('[data-act-sale]', main).forEach(i => i.onchange = () => { const c = byId('contacts', i.dataset.actSale); if (c) { c.salePrice = +String(i.value).replace(/[^\d.]/g, '') || 0; save(); toast('Saved'); rerender(); } });
};
document.addEventListener('click', e => {
  const a = e.target.closest('[data-act]'); if (!a) return; const d = a.dataset;
  switch (d.act) {
    case 'g-copy': (navigator.clipboard ? navigator.clipboard.writeText(d.text) : Promise.reject()).then(() => toast('Copied'), () => toast("Couldn't copy here")); break;
    case 'lender-send': { const c = byId('contacts', d.id); const sel = $('#lpick-' + d.id); const lid = sel && sel.value; if (!c || !lid) { toast('Pick a lender first'); break; } const l = G().lenders.find(x => x.id === lid);
      c.lenderHandoff = { lenderId: lid, status: 'sent', sentAt: today(), updatedAt: today() }; S.acts.unshift({ id: uid(), at: today(), ts: Date.now(), type: 'contact', tid: c.id, kind: 'lender', outcome: '', note: 'Sent to ' + lenderName(lid) }); save();
      const txt = lenderIntro(c, l); closeModal();
      const m = modal(`<h2>Introduce ${esc(fullName(c))} to ${esc(l.name)}</h2><p class="small muted">Logged as sent. Here's an intro you can send; Porchside doesn't send it.</p><div class="script">${esc(txt)}</div><div class="inline" style="margin-top:8px">${draftBtns(txt, l.phone, l.email, 'Buyer intro: ' + fullName(c))}</div><div class="mf"><button class="btn pri" data-x>Done</button></div>`);
      m.querySelector('[data-x]').onclick = () => { closeModal(); reopenDetail(); rerender(); }; break; }
    case 'lender-clear': { const c = byId('contacts', d.id); if (c) { delete c.lenderHandoff; save(); toast('Removed'); reopenDetail(); rerender(); } break; }
    case 'rv-asked': { const x = byId('deals', d.id); if (!x) break; if (x.review) x.review.nudged = today(); else x.review = { askedAt: today() }; const c = x.srcType === 'contact' && byId('contacts', x.srcId); if (c) S.acts.unshift({ id: uid(), at: today(), ts: Date.now(), type: 'contact', tid: c.id, kind: 'reviewask', outcome: 'sent', note: x.review.nudged ? 'Review nudge' : 'Asked for a Google review' }); save(); toast('Logged'); rerender(); break; }
    case 'rv-left': { const x = byId('deals', d.id); if (!x) break; x.review = Object.assign(x.review || {}, { left: today() }); const c = x.srcType === 'contact' && byId('contacts', x.srcId); if (c) logAct('contact', c.id, 'review', '', 'Left a Google review'); save(); toast('Nice! Review counted'); rerender(); break; }
    case 'eq-sent': { const c = byId('contacts', d.id); if (c) { logAct('contact', c.id, 'equity', 'sent', 'Yearly equity review'); toast('Logged'); rerender(); } break; }
    case 'cost-del': { const g = G(); g.costs = g.costs.filter(x => x.id !== d.id); save(); toast('Removed'); rerender(); break; }
  }
});
/* Today: what's waiting on the Growth tab */
function growthTodaySection() {
  const rv = reviewRows().filter(x => x.due).length;
  const eq = pastClients().filter(c => { const q = equityFor(c); if (!q.due) return false; const n = q.base && nextAnniversary(q.base); return !q.last || (n && daysBetween(today(), n) <= 30); }).length;
  const st = S.contacts.filter(c => c.lenderHandoff && handoffStale(c.lenderHandoff)).length;
  if (!rv && !eq && !st) return '';
  return `<section class="card" style="margin-top:14px"><h3 style="margin-top:0">Growth</h3><ul class="datelist">${rv ? `<li><span class="kind k-deal">Reviews</span><div>${rv} closing${rv === 1 ? '' : 's'} to ask for a Google review</div></li>` : ''}${eq ? `<li><span class="kind k-soi">Equity</span><div>${eq} past client${eq === 1 ? '' : 's'} due a yearly equity review</div></li>` : ''}${st ? `<li><span class="kind k-exp">Lender</span><div>${st} buyer${st === 1 ? '' : 's'} with no lender update in 2 weeks</div></li>` : ''}</ul><p style="margin-top:6px"><button class="btn sm" data-act="go" data-to="growth">Open Growth</button></p></section>`;
}
