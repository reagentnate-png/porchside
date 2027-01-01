/* ============================================================
   Giveaways, on the Events tab.
   A giveaway is an event with an entry page instead of an RSVP page:
   first and last name, email, mobile, ZIP, a box for "18+, Michigan,
   agree to the rules", and separate unticked boxes for email and text
   updates. One entry per email and phone (the database checks it, and
   also refuses entries outside the entry window).
   Entries come into Porchside like RSVPs. Someone already in your
   sphere keeps every field as it is and gets the giveaway tag and an
   "Entered" note. Anyone new is added as 3rd+ with the giveaway's source
   and tag. Nothing goes to Lofty.
   The page can't be published until the rules have no [blanks], there's
   a prize, and you've ticked that your broker approved the rules.
   After entries close, "Draw a winner" picks one entry at random and
   records who, when and how many were in the pool.
   ============================================================ */
Object.assign(ACT_KINDS, { giveaway: 'Giveaway entry' }); NOT_TOUCH.add('giveaway');
const GW_RULES = `[Giveaway name] Official Rules

NO PURCHASE NECESSARY TO ENTER OR WIN. A PURCHASE, OR BUYING, SELLING OR LEASING A HOME, WILL NOT IMPROVE YOUR CHANCES OF WINNING. VOID WHERE PROHIBITED.

Sponsor. [Sponsor's legal name, as the broker decides: Nathaniel Richards, REALTOR, with LPT Realty, or LPT Realty itself], [LPT Realty name, Michigan office street address and phone, as the broker approves].

Eligibility. Open to legal residents of Michigan who are 18 or older when they enter. Not open to the Sponsor, employees and agents of LPT Realty, employees of any prize partner, or the immediate family (spouse, parents, children, siblings) and household members of any of them.

Entry period. Starts [start date] at 12:00 AM Eastern Time and ends [end date] at 11:59 PM Eastern Time. The Sponsor's clock is the official clock.

How to enter. Fill in the entry form at [entry page address] with your first and last name, email address, mobile phone number and ZIP code, and agree to these rules. Limit one entry per person, per email address and per phone number. Extra entries, and entries made by scripts, bots or other automated means, are void. You do not have to follow, like, comment on, share or tag anyone on any social media account to enter, and doing so does not enter you.

Prize. One (1) prize: [prize description]. Approximate retail value: $[amount]. Gift cards are subject to the issuer's terms. No cash instead of the prize, and the prize can't be transferred. The Sponsor may substitute a prize of equal or greater value if the stated prize becomes unavailable. The winner is responsible for any taxes.

Odds. The odds of winning depend on the number of eligible entries received.

Winner selection. On [draw date], the Sponsor will select one winner at random from all eligible entries received. The winner is not chosen in advance. The Sponsor's decisions are final.

Notification. The Sponsor will contact the selected entrant by email and phone. They must reply within [reply window] and may be asked to confirm their eligibility. If they don't reply in time, aren't eligible, or the notice can't be delivered, the Sponsor will select an alternate at random.

Delivery. The Sponsor will deliver the prize by [delivery date], in person in Southeast Michigan or by mail to a Michigan address.

Publicity. The Sponsor will share the winner's first name and city, or photo, only with the winner's written permission.

Your information. The Sponsor uses entry information to run this giveaway and contact entrants about it. The Sponsor will send you email or text updates only if you checked those boxes, and you can opt out at any time. You don't have to agree to texts to enter. Message and data rates may apply. The Sponsor does not sell entrant information.

Instagram and Facebook. This giveaway is in no way sponsored, endorsed or administered by, or associated with, Instagram, Facebook or Meta Platforms, Inc. By entering, each entrant fully releases Instagram, Facebook and Meta Platforms, Inc. from any and all liability related to this giveaway. Questions go to the Sponsor, not to Meta.

No obligation. Entering creates no client, agency or other relationship with the Sponsor or LPT Realty and no obligation to use their services.

General. The Sponsor may disqualify anyone who tampers with entry or breaks these rules, and may cancel or change the giveaway if fraud or technical failure affects it, then select from eligible entries received before the problem. The Sponsor is not responsible for lost, late or incomplete entries. By entering, entrants release the Sponsor, LPT Realty and any prize partner from liability for injury or loss from taking part or from the prize, as far as the law allows. Michigan law governs these rules.

Winner's name. For the winner's first name and city, email [contact email] within 30 days after the draw.`;
const gwLong = iso => { const d = parseD(iso); return d ? d.toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' }) : '[date]'; };
/* Fill the blanks we know; the sponsor lines, prize and contact stay for you and your broker */
function gwFillRules(e) {
  return GW_RULES.replace('[Giveaway name]', e.name).replace('[start date]', gwLong(e.opens)).replace('[end date]', gwLong(e.closes)).replace('[draw date]', gwLong(e.date))
    .replace('[reply window]', e.reply || '48 hours').replace('[delivery date]', e.deliver ? gwLong(e.deliver) : '[delivery date]')
    .replace('[entry page address]', e.pageId ? EVENT_PAGE + e.pageId : '[entry page address]')
    .replace('[prize description]', e.prize || '[prize description]').replace('$[amount]', e.value ? '$' + String(e.value).replace(/^\$/, '') : '$[amount]');
}
/* Fill the blanks Porchside knows (entry page, prize, value) in rules you may have edited */
function gwRefill(e) {
  if (!e.rules) return;
  if (e.pageId) e.rules = e.rules.replace('[entry page address]', EVENT_PAGE + e.pageId);
  if (e.prize) e.rules = e.rules.replace('[prize description]', e.prize);
  if (e.value) e.rules = e.rules.replace('$[amount]', '$' + String(e.value).replace(/^\$/, ''));
}
function gwBlocker(e) {
  if (!e.opens || !e.closes || !e.date) return 'Add the entry dates and the draw date first';
  if (!e.prize) return 'Add the prize first';
  if (/\[[^\]]*\]/.test(e.rules || '')) return 'Fill in the [blanks] in the official rules first';
  if (!e.brokerOk) return 'Tick that your broker approved the rules first';
  return '';
}
function gwNew(o) {
  const e = { id: uid(), kind: 'Giveaway', giveaway: true, invited: [], rsvp: [], attended: [], web: [], draws: [], time: '', end: '', place: '', address: '', capacity: 0, askPhone: true, brokerOk: false, ...o };
  e.tag = e.tag || ('Giveaway-' + e.name.replace(/[^A-Za-z0-9]+/g, '').slice(0, 14));
  e.source = e.source || ('Giveaway: ' + e.name + ' ' + String(e.date || '').slice(0, 4)).trim();
  e.rules = e.rules || gwFillRules(e);
  return e;
}
function gwForm() {
  const b = modal(`<h2>Set up a giveaway</h2><form id="gwf"><div class="grid2"><label class="f wide"><span>Name</span><input name="name" required placeholder="Date night on me"></label><label class="f"><span>Entries open</span><input type="date" name="opens" required></label><label class="f"><span>Entries close (11:59 PM)</span><input type="date" name="closes" required></label><label class="f"><span>Draw the winner</span><input type="date" name="date" required></label><label class="f"><span>Prize in hand by</span><input type="date" name="deliver"></label><label class="f wide"><span>Prize</span><input name="prize" placeholder="a $150 gift card to a Metro Detroit restaurant"></label><label class="f"><span>Value ($)</span><input name="value" inputmode="numeric"></label><label class="f"><span>Winner has to reply within</span><select name="reply"><option>48 hours</option><option>24 hours</option></select></label><label class="f wide"><span>About (shows on the entry page)</span><textarea name="about" rows="3"></textarea></label></div>
  <p class="small muted">Porchside fills in the official rules with these dates. The sponsor lines, prize and contact email stay as blanks for you and your broker. The entry page can't go live until they're filled in and you tick that your broker approved them.</p>
  <div class="mf"><button type="button" class="btn" data-x>Cancel</button><button class="btn pri">Save giveaway</button></div></form>`);
  b.querySelector('[data-x]').onclick = closeModal;
  $('#gwf').onsubmit = ev => { ev.preventDefault(); const f = Object.fromEntries(new FormData(ev.target)); Object.keys(f).forEach(k => f[k] = String(f[k]).trim());
    if (f.closes < f.opens || f.date < f.closes) { toast('Entries have to close after they open, and the draw comes after that'); return; }
    const e = gwNew(f); S.events = S.events || []; S.events.push(e); save(); closeModal(); toast('Giveaway saved'); rerender(); openEvent(e.id); };
}
/* An entry from the page: match or add the person */
function gwTakeEntry(e, r, c) {
  const x = r.extra || {}; const at = String(r.created_at || new Date().toISOString()).slice(0, 10);
  const consent = { email: !!x.consentEmail, text: !!x.consentText, at, wording: x.textWording || '', rules: x.rulesVersion || '', from: e.name };
  if (c) {
    if (!hasTag(c, e.tag)) setTag(c, e.tag, true);
    if ((consent.email || consent.text) && !c.consent) c.consent = consent;
  } else {
    const parts = String(r.name || '').trim().split(/\s+/);
    c = { id: uid(), first: parts.shift() || '', last: parts.join(' '), phone: '', email: r.email || '', address: '', tier: '3rd+', source: e.source, tags: e.tag, created: today(), lat: null, lng: null, notes: `Entered ${e.name}${x.zip ? ' · ZIP ' + x.zip : ''}${x.ig ? ' · IG ' + x.ig : ''}${x.heard ? ' · heard via ' + x.heard : ''}`, consent, __new: true };
    setPhones(c, [r.phone || '']); S.contacts.push(c);
  }
  S.acts.unshift({ id: uid(), at, ts: Date.now(), type: 'contact', tid: c.id, kind: 'giveaway', note: 'Entered ' + e.name });
  return c;
}
function gwStats(e) { const web = e.web || []; return { entries: web.length, fresh: web.filter(w => w.isNew).length }; }
function gwRowHtml(e) {
  const t = today(), d = parseD(e.date), st = gwStats(e); const open = e.opens && e.opens <= t && t <= e.closes;
  const state = e.published ? (open ? '<span class="tag good">Entries open</span>' : t < e.opens ? '<span class="tag">Page live, opens ' + esc(niceDate(e.opens)) + '</span>' : '<span class="tag">Entries closed</span>') : '<span class="tag">Entry page not live</span>';
  return `<li class="row"><div class="evdate"><small>${d.toLocaleDateString(undefined, { month: 'short' })}</small><b>${d.getDate()}</b></div><div class="row-main"><div class="row-t"><b>${esc(e.name)}</b> <span class="tag">Giveaway</span> ${state}</div><div class="row-s">Entries ${esc(niceDate(e.opens))} to ${esc(niceDate(e.closes))} · draw ${esc(niceDate(e.date))}${e.prize ? ' · ' + esc(e.prize) : ''} · ${st.entries} entr${st.entries === 1 ? 'y' : 'ies'}, ${st.fresh} new to your sphere</div></div><div class="row-act">${e.published ? `<button class="btn sm" data-act="g-copy" data-text="${esc(EVENT_PAGE + e.pageId)}">Copy entry link</button>` : ''}<button class="btn sm pri" data-act="open-event" data-id="${e.id}">${e.published ? 'Entries' : 'Finish setup'}</button></div></li>`;
}
function gwDetailsHtml(e) {
  gwRefill(e);
  const link = e.pageId ? EVENT_PAGE + e.pageId : ''; const st = gwStats(e); const why = gwBlocker(e); const t = today();
  const draws = (e.draws || []).map((w, i) => { const c = byId('contacts', w.cid) || {}; return `<li>${i ? 'Alternate' : 'Winner'}: <b>${esc(fullName(c))}</b> · ${esc(c.email || '')} ${esc(allPhones(c)[0] || '')} <span class="muted">(drawn ${esc(niceDate(w.at.slice(0, 10)))} from ${w.pool} entries)</span></li>`; }).join('');
  return `<div style="margin:8px 0"><div class="grid2">
  <label class="f"><span>Entries open</span><input type="date" data-ev="opens" value="${esc(e.opens || '')}"></label><label class="f"><span>Entries close (11:59 PM)</span><input type="date" data-ev="closes" value="${esc(e.closes || '')}"></label>
  <label class="f wide"><span>Prize</span><input data-ev="prize" value="${esc(e.prize || '')}" placeholder="a $150 gift card to a Metro Detroit restaurant"></label><label class="f"><span>Value ($)</span><input data-ev="value" value="${esc(e.value || '')}"></label><label class="f"><span>Tag for entrants</span><input data-ev="tag" value="${esc(e.tag || '')}"></label>
  <label class="f wide"><span>About (shows on the entry page)</span><textarea rows="3" data-ev="about">${esc(e.about || '')}</textarea></label>
  <label class="f wide"><span>Official rules (fill in every [blank] with your broker)</span><textarea rows="8" data-ev="rules">${esc(e.rules || '')}</textarea></label></div>
  <label class="check small"><input type="checkbox" data-ev="brokerOk"${e.brokerOk ? ' checked' : ''}> My broker approved these rules and the post wording</label>
  <div class="inline" style="margin-top:8px"><button class="btn sm pri" data-act="ev-publish" data-id="${e.id}"${why && !e.published ? ' title="' + esc(why) + '"' : ''}>${e.published ? 'Update the entry page' : 'Publish the entry page'}</button>${e.published ? `<button class="btn sm ghost" data-act="ev-unpublish" data-id="${e.id}">Take the page down</button>` : ''}${t > (e.closes || '9') ? `<button class="btn sm" data-act="gw-draw" data-id="${e.id}">${(e.draws || []).length ? 'Draw an alternate' : 'Draw a winner'}</button>` : ''}</div>
  ${why && !e.published ? `<p class="small muted" style="margin-top:6px">Before it can go live: ${esc(why.replace(/ first$/, '').toLowerCase())}.</p>` : ''}
  ${link && e.published ? `<p class="small" style="margin-top:8px">Entry page: <a href="${esc(link)}" target="_blank" rel="noopener">${esc(link)}</a> <button class="btn sm" data-act="g-copy" data-text="${esc(link)}">Copy link</button></p>` : ''}
  <p class="small" style="margin-top:6px">${st.entries} entr${st.entries === 1 ? 'y' : 'ies'} so far, ${st.fresh} new to your sphere. New people join as 3rd+ with the tag ${esc(e.tag)}; anyone already in your sphere keeps everything as it is.</p>
  ${draws ? `<ul class="small">${draws}</ul>` : ''}</div>`;
}
function gwDraw(id) {
  const e = byId('events', id); if (!e) return;
  if (today() <= e.closes) { toast('Entries are still open'); return; }
  const taken = new Set((e.draws || []).map(w => w.cid)); const pool = [...new Set((e.web || []).map(w => w.cid))].filter(c => !taken.has(c) && byId('contacts', c));
  if (!pool.length) { toast(taken.size ? 'No one left to draw' : 'No entries yet'); return; }
  const r = new Uint32Array(1); (window.crypto || {}).getRandomValues ? crypto.getRandomValues(r) : (r[0] = Math.floor(Math.random() * 4294967295));
  const cid = pool[r[0] % pool.length]; e.draws = e.draws || []; e.draws.push({ cid, at: new Date().toISOString(), pool: pool.length + taken.size });
  const c = byId('contacts', cid); S.acts.unshift({ id: uid(), at: today(), ts: Date.now(), type: 'contact', tid: cid, kind: 'giveaway', note: `${e.draws.length > 1 ? 'Drawn as alternate' : 'Drawn as winner'}: ${e.name}` });
  save(); toast(`${e.draws.length > 1 ? 'Alternate' : 'Winner'}: ${fullName(c)}`); openEvent(e.id);
}

/* ---------- things made for you outside this tab ----------
   When Claude sets something up for you (like a giveaway) while Porchside
   is open in another tab, writing straight into your saved data would be
   lost the next time that tab saves. So it lands in a small inbox instead,
   and Porchside adds it here the next time it draws a screen. An item you
   already have, or one you deleted after it arrived, isn't added twice. */
let inboxBusy = false, inboxAt = 0;
async function inboxPull(force) {
  if (inboxBusy || typeof sb === 'undefined' || !sb || typeof me === 'undefined' || !me || !S || S.sample) return;
  if (!force && Date.now() - inboxAt < 60 * 1000) return; inboxBusy = true; inboxAt = Date.now();
  try {
    const { data, error } = await sb.from('workspace_inbox').select('id, kind, item, note').is('applied_at', null).order('created_at').limit(50);
    if (error || !data || !data.length) return;
    let added = 0, patched = 0; S.inboxSeen = S.inboxSeen || [];
    for (const r of data) {
      if (!S.inboxSeen.includes(r.id) && r.kind === 'event' && r.item && r.item.id && !byId('events', r.item.id)) { S.events = S.events || []; S.events.push(r.item); added++; }
      /* a small fix to something already here: swap one exact piece of text in one field, only if that text is still there */
      if (!S.inboxSeen.includes(r.id) && r.kind === 'event-fix' && r.item) { const ev = byId('events', r.item.id); const f = r.item.field; if (ev && typeof ev[f] === 'string' && ev[f].includes(r.item.find)) { ev[f] = ev[f].split(r.item.find).join(r.item.put); patched++; } }
      if (!S.inboxSeen.includes(r.id)) S.inboxSeen.push(r.id);
    }
    save();
    await sb.from('workspace_inbox').update({ applied_at: new Date().toISOString() }).in('id', data.map(r => r.id));
    if (patched && !added) { toast('Updated: ' + patched + ' change' + (patched === 1 ? '' : 's') + ' from Claude'); rerender(); }
    if (added) { toast(added === 1 ? 'Added: ' + (data.find(r => r.kind === 'event') || {}).item.name : added + ' items added'); rerender(); }
  } catch (err) {} finally { inboxBusy = false; }
}
const _renderInbox = render;
render = function () { try { inboxPull(false); } catch (err) {} return _renderInbox.apply(this, arguments); };
