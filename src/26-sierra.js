/* ---------- Sierra Interactive ----------
   The private server reads the account's active Sierra leads (read only) into social_sync.sierra.
   Import leads links them to people already here (by Sierra id, email, phone or name) or adds
   them with no tier and source "Sierra", so nothing comes due until you tier them. Each person
   keeps their Sierra status and assigned agent, refreshed on every import. Sierra is never changed. */
async function sierraLeadsNow() {
  if (typeof sb === 'undefined' || !sb || typeof me === 'undefined' || !me) throw new Error('Sign in to Porchside first');
  const { data, error } = await sb.from('social_sync').select('data, updated_at').eq('user_id', me.id).maybeSingle();
  if (error) throw new Error(error.message || 'Porchside couldn\'t read your Sierra leads');
  const si = data && data.data && data.data.sierra;
  if (!si || !Array.isArray(si.leads)) throw new Error('Sierra hasn\'t been read yet. Press Pull now, then try again');
  return si;
}
function planSierraImport(leads) {
  const plan = { match: [], add: [], skip: 0 };
  const byName = new Map(); S.contacts.forEach(c => { const k = normName(c.first) + '|' + normName(c.last); byName.set(k, byName.has(k) ? null : c); });
  const taken = new Set();
  for (const L of leads) {
    const id = String(L.id || ''); if (!id || (!L.first && !L.last && !L.email)) { plan.skip++; continue; }
    const ph = digits10(L.phone), em = String(L.email || '').toLowerCase();
    let c = S.contacts.find(x => String(x.sierraId || '') === id);
    if (!c && em) c = S.contacts.find(x => x.email && String(x.email).toLowerCase() === em);
    if (!c && ph.length === 10) c = S.contacts.find(x => allPhones(x).some(p => digits10(p) === ph));
    if (!c && (L.first || L.last)) c = byName.get(normName(L.first) + '|' + normName(L.last)) || null;
    if (c && taken.has(c.id)) c = null; /* two Sierra leads on one person: the second is added, to merge by hand */
    if (c) taken.add(c.id);
    (c ? plan.match : plan.add).push({ L, c });
  }
  return plan;
}
function runSierraImport(plan) {
  const seen = today(); let filled = 0;
  const mark = (c, L) => { c.sierraId = String(L.id); c.sierraStatus = L.status || ''; c.sierraAgent = L.agent || ''; c.sierraSeen = seen; };
  for (const { L, c } of plan.match) {
    mark(c, L);
    if (!c.email && L.email) { c.email = L.email; filled++; }
    if (L.phone && !allPhones(c).some(p => digits10(p) === digits10(L.phone))) { setPhones(c, [...allPhones(c), L.phone]); filled++; }
    if (!c.address && L.address) { c.address = L.address; filled++; }
  }
  for (const { L } of plan.add) {
    const nc = { id: uid(), first: L.first || '', last: L.last || '', phone: '', email: L.email || '', address: L.address || '', birthday: '',
      tags: '', tier: '', source: 'Sierra', lastTouch: '', created: today(), lat: null, lng: null };
    setPhones(nc, L.phone ? [L.phone] : []); mark(nc, L); S.contacts.push(nc);
  }
  S.sierraImport = { at: seen, added: plan.add.length, matched: plan.match.length };
  bumpRhythm(); save();
  return { added: plan.add.length, matched: plan.match.length, filled };
}
async function sierraImportFlow() {
  const m = modal(`<h2>Import leads from Sierra</h2><p class="muted" id="si-msg">Reading your Sierra leads…</p><div class="mf"><button class="btn" data-x>Cancel</button></div>`);
  m.querySelector('[data-x]').onclick = closeModal;
  try {
    const si = await sierraLeadsNow(); if (!$('#modal')) return;
    const plan = planSierraImport(si.leads);
    const by = {}; si.leads.forEach(l => { const k = l.status || 'No status'; by[k] = (by[k] || 0) + 1; });
    m.innerHTML = `<h2>Import leads from Sierra</h2>
    <p>Sierra has <b>${si.leads.length.toLocaleString()}</b> active leads${si.capped ? ` (the newest of ${Number(si.total).toLocaleString()})` : ''}, read ${esc(new Date(si.at).toLocaleString())}: ${Object.entries(by).sort((a, b) => b[1] - a[1]).map(([k, n]) => `${n.toLocaleString()} ${esc(k)}`).join(', ')}.</p>
    <ul class="small" style="margin:8px 0 12px;padding-left:18px;line-height:1.7">
      <li><b>${plan.match.length.toLocaleString()}</b> are already here. Porchside links them to Sierra and fills in a missing email, phone or address. Nothing already on a card is replaced.</li>
      <li><b>${plan.add.length.toLocaleString()}</b> are new. They're added with no tier and source "Sierra", so nothing comes due until you tier them.</li>
      ${plan.skip ? `<li>${plan.skip} have no name or email and are skipped.</li>` : ''}
    </ul>
    <p class="small muted">Each person shows their Sierra status and agent. Sierra itself isn't changed.</p>
    <div class="mf"><button class="btn" data-x>Cancel</button><button class="btn pri" data-y>Import ${(plan.match.length + plan.add.length).toLocaleString()} leads</button></div>`;
    m.querySelector('[data-x]').onclick = closeModal;
    m.querySelector('[data-y]').onclick = () => {
      const r = runSierraImport(plan);
      m.innerHTML = `<h2>Import finished</h2><p>${r.matched.toLocaleString()} linked to people already here${r.filled ? ` (${r.filled} details filled in)` : ''}, ${r.added.toLocaleString()} added with no tier.</p><div class="mf"><button class="btn" data-x>Done</button><button class="btn pri" data-go>See them</button></div>`;
      m.querySelector('[data-x]').onclick = () => { closeModal(); rerender(); };
      m.querySelector('[data-go]').onclick = () => { closeModal(); soiUI.tier = 'sierra'; go('soi'); };
    };
  } catch (e) { const el = $('#si-msg'); if (el) el.textContent = 'Sierra: ' + e.message + '.'; }
}
document.addEventListener('click', e => { const a = e.target.closest('[data-act="sierra-import"]'); if (a) sierraImportFlow(); });
