/* ============================================================
   Address form (/card on your own site): people type in where to mail their card.
   - Same phone or email as one person here, and the name fits: blanks on their card are filled in. An address
     that differs from the one on file waits as a suggestion instead of replacing it.
   - Only the name fits: everything waits as a suggestion you approve.
   - Nobody fits: they're added as a new person with no tier.
   Filling it out isn't a hand-raise. Whether they agreed to calls and texts goes in their History with the wording.
   ============================================================ */
Object.assign(ACT_KINDS, { addrform: 'Filled out your address form' }); NOT_TOUCH.add('addrform');
const AF_SRC = 'your address form';
let afBusy = false, afAt = 0;
function afAddress(r) {
  const t = s => String(s || '').replace(/\s+/g, ' ').trim(); let u = t(r.unit);
  if (/^#?\s*[a-z]?\d+[a-z]?$|^[a-z]$/i.test(u)) u = 'Unit ' + u.replace(/^#\s*/, '');
  return `${[t(r.street).replace(/,+$/, ''), u].filter(Boolean).join(' ')}, ${t(r.city)}, ${t(r.state).toUpperCase()} ${t(r.zip)}`;
}
/* Who this could be. sure: one person with the same phone or email whose name fits. */
function afMatch(r) {
  const who = { id: '_form', first: r.first, last: r.last, phone: r.phone || '', email: r.email || '' };
  const hits = S.contacts.map(c => ({ c, why: dupReasons(who, c) })).filter(x => x.why.length);
  const reach = x => x.why.includes('same phone') || x.why.includes('same email'), named = x => x.why.some(w => /name/.test(w));
  const both = hits.filter(x => reach(x) && named(x)); if (both.length === 1) return { sure: both[0].c, maybe: [] };
  const exact = hits.filter(x => x.why.includes('same name'));
  const maybe = both.length ? both : exact.length ? exact : hits;
  return { sure: null, maybe: maybe.slice(0, 4).map(x => x.c), look: !(exact.length === 1 && maybe.length === 1) };
}
const afNote = x => [`From your address form: ${x.address}`, x.source ? 'Came from: ' + x.source : '',
  x.consent ? 'Agreed to calls and texts at ' + x.phone + ' on ' + new Date(x.at).toLocaleString() + ': "' + x.consentText + '"' : 'Did not agree to calls or texts from the assistant'].filter(Boolean).join(' · ');
const afLog = (x, c) => { x.cid = c.id; x.open = false; logAct('contact', c.id, 'addrform', x.consent ? 'optin' : 'nooptin', afNote(x)); };
function afSetAddress(c, v) { c.address = v; c.lat = null; c.lng = null; delete c.addrSrc; delete c.mailBack; }
const afAdd = x => { const c = { id: 'af' + x.id.replace(/-/g, '').slice(0, 14), first: x.first, last: x.last, phone: '', email: x.email, address: x.address, tier: '', source: 'Address form', tags: '', created: today(), lat: null, lng: null, notes: '' }; setPhones(c, [x.phone]); S.contacts.push(c); afLog(x, c); return c; };
/* A suggestion from the form was approved: that's the person, so note their answer on the card */
function afSettle(r, c) {
  if (r.field === 'address' && c.address === r.value) afSetAddress(c, r.value);
  const x = (S.addrForms || []).find(f => f.open && f.cids.includes(c.id) && [f.address, f.phone, f.email].includes(r.value)); if (x) afLog(x, c);
  return true;
}
async function pullAddrForms(force) {
  if (afBusy || typeof sb === 'undefined' || !sb || typeof me === 'undefined' || !me || !S || S.sample) return;
  if (!force && Date.now() - afAt < 5 * 60 * 1000) return; afBusy = true; afAt = Date.now();
  try {
    await cloudFresh();
    const { data, error } = await sb.from('address_intake').select('*').order('created_at').limit(5000);
    if (error || !data || !data.length) return;
    S.addrForms = S.addrForms || []; const unmarked = [], known = new Set(S.addrForms.map(x => x.id)); let n = 0, asked = 0;
    for (const r of data) {
      if (!r.imported_at) unmarked.push(r.id);
      if (known.has(r.id)) continue;
      const x = { id: r.id, at: r.created_at, first: String(r.first || '').trim(), last: String(r.last || '').trim(), address: afAddress(r), phone: r.phone ? normPhone(r.phone) : '', email: String(r.email || '').trim(), consent: !!r.consent, consentText: r.consent_text || '', source: r.source || '', cid: '', cids: [], open: false };
      const { sure, maybe, look } = afMatch(r), sug = [];
      const ask = (c, field, value, why) => { if (value) sug.push({ owner_id: me.id, contact_id: c.id, field, value, source: AF_SRC + ' on ' + new Date(r.created_at).toLocaleDateString(undefined, { month: 'short', day: 'numeric' }) + why }); };
      if (sure) { if (sure.address && normAddr(sure.address) !== normAddr(x.address)) ask(sure, 'address', x.address, ', same phone or email'); }
      else for (const c of maybe) {
        const why = look ? ', check it\'s them: ' + [x.first, x.last].join(' ') : ', same name';
        if (normAddr(c.address) !== normAddr(x.address)) ask(c, 'address', x.address, why);
        if (x.phone && !allPhones(c).some(p => phoneKey(p) === phoneKey(x.phone))) ask(c, 'phone', x.phone, why);
        if (x.email && String(c.email || '').trim().toLowerCase() !== x.email.toLowerCase()) ask(c, 'email', x.email, why);
      }
      /* Suggestions are saved first. If that fails, this answer is left for the next visit. */
      if (sug.length) { const { error: e2 } = await sb.from('contact_suggestions').upsert(sug, { onConflict: 'owner_id,contact_id,field,value', ignoreDuplicates: true }); if (e2) continue; asked++; }
      if (sure) {
        if (!sure.address) afSetAddress(sure, x.address);
        if (!sure.email) sure.email = x.email;
        if (x.phone) setPhones(sure, [...allPhones(sure), x.phone]);
        afLog(x, sure);
      } else if (maybe.length) { x.cids = maybe.map(c => c.id); if (sug.length) x.open = true; else afLog(x, maybe[0]); }
      else afAdd(x);
      S.addrForms.unshift(x); known.add(x.id); n++;
    }
    if (n) {
      save(); clearTimeout(cloudT); cloudDirty = true; await pushCloud(); if (cloudDirty) return;
      toast(n + (n === 1 ? ' person' : ' people') + ' sent you an address');
    }
    const mark = unmarked.filter(id => S.addrForms.some(x => x.id === id));
    if (mark.length) await sb.from('address_intake').update({ imported_at: new Date().toISOString() }).in('id', mark);
    if (asked) enrichPull(true);
    if (n && (route === 'today' || route === 'contacts')) rerender();
  } catch (e) { /* the table may not exist yet, or the network hiccuped; the next visit to Today tries again */ }
  finally { afBusy = false; }
}
/* Approving or dismissing one of the form's suggestions, one at a time or all at once */
{ const _decide = enrichDecide, _all = enrichAddAll, mine = r => r && String(r.source || '').startsWith(AF_SRC);
  const settle = rows => { let hit = false; for (const r of rows) { const c = byId('contacts', r.contact_id); if (c && afSettle(r, c)) hit = true; } if (hit) { save(); rerender(); } };
  enrichDecide = async function (id, use) {
    const r = enrichList.find(x => x.id === id);
    if (use && mine(r) && r.field === 'phone') { const c = byId('contacts', r.contact_id), had = c ? allPhones(c) : []; await _decide(id, use); if (c && had.length) { setPhones(c, [...had, c.phone]); save(); } }
    else await _decide(id, use);
    if (use && mine(r)) settle([r]);
    if (!use && mine(r)) afDismissed(r);
  };
  enrichAddAll = async function (ids) { const set = new Set(ids.map(String)), rows = enrichList.filter(r => set.has(String(r.id)) && mine(r)); await _all(ids); settle(rows); }; }
/* Every address suggestion for an answer was dismissed: nobody here is them, so offer to add them as a new person */
function afDismissed(r) {
  if (r.field !== 'address') return;
  const x = (S.addrForms || []).find(f => f.open && f.cids.includes(r.contact_id) && f.address === r.value); if (!x) return;
  if (enrichList.some(o => o.field === 'address' && o.value === x.address && x.cids.includes(o.contact_id))) return;
  const m = modal(`<h2>Add ${esc(x.first + ' ' + x.last)} as a new person?</h2><p>${esc(x.first)} sent you ${esc(x.address)} on your address form, and you said it isn't for the person already here.</p><div class="mf"><button class="btn" data-x>No, drop it</button><button class="btn pri" data-y>Add them</button></div>`);
  m.querySelector('[data-x]').onclick = () => { x.open = false; save(); closeModal(); };
  m.querySelector('[data-y]').onclick = () => { x.cids = []; const c = afAdd(x); save(); closeModal(); toast(fullName(c) + ' added'); rerender(); };
}
/* A merge keeps the form's answer with the person who stays */
{ const _merge = mergeContacts; mergeContacts = function (keepId, dupId, pick) { const ok = _merge(keepId, dupId, pick); if (ok !== false) for (const x of S.addrForms || []) { if (x.cid === dupId) x.cid = keepId; if (x.cids) x.cids = [...new Set(x.cids.map(i => i === dupId ? keepId : i))]; } if (ok !== false && S.addrForms) save(); return ok; }; }
/* Check for new answers whenever Today draws */
{ const _today = goalsTodaySection; goalsTodaySection = function () { setTimeout(() => pullAddrForms(false), 0); return _today(); }; }
