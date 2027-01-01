/* ============================================================
   Automatic phone lookups with Tracerfy.
   You connect your own Tracerfy key under Integrations, set a monthly
   limit and turn lookups on. Porchside's private server then looks up
   1st and 2nd tier people who have an address and no number, now and as
   you add them, and checks each number found against the Do Not Call
   lists. Numbers wait under "Fill in missing info" for your tap. A number
   that came from a lookup has no Call or Text button until its check is
   back clear, whatever tier the person is in.
   ============================================================ */
const LOOK_EACH = 0.02;
const lookSrc = r => /^Tracerfy/.test((r && r.source) || '');
/* Remember which numbers came from a lookup, so they wait for their check */
function lookMark(c, r) { if (r.field !== 'phone' || !lookSrc(r)) return; c.lookupPhones = [...new Set([...(c.lookupPhones || []), phoneKey(r.value)])]; }
let lookState = { at: 0, busy: false, set: null, spent: 0, tried: new Set(), ok: false };
const lookMoney = n => '$' + (Math.round(n * 100) / 100).toFixed(2);
function lookLoad(force) {
  if (lookState.busy || (!force && Date.now() - lookState.at < 120000) || typeof sb === 'undefined' || !sb || typeof me === 'undefined' || !me || S.sample) return;
  lookState.busy = true;
  const since = new Date(Date.now() - 32 * 864e5).toISOString(), month = today().slice(0, 7);
  Promise.all([sb.from('lookup_settings').select('is_on, monthly_cap').eq('owner_id', me.id).maybeSingle(), sb.from('lookup_log').select('kind, contact_id, status, max_cost, cost, created_at').gte('created_at', since).limit(5000)])
    .then(([a, b]) => {
      if (a.error || b.error) return;
      const rows = (b.data || []).filter(r => iso(new Date(r.created_at)).slice(0, 7) === month);
      lookState.ok = true; lookState.set = a.data || { is_on: false, monthly_cap: 20, fresh: true };
      lookState.spent = rows.reduce((s, r) => s + (['sending', 'waiting', 'held'].includes(r.status) ? Math.max(+r.max_cost, +r.cost || 0) : +r.cost || 0), 0);
      lookState.tried = new Set((b.data || []).filter(r => r.kind === 'trace' && r.status !== 'failed').map(r => r.contact_id));
    }).catch(() => {}).finally(() => { lookState.busy = false; lookState.at = Date.now(); if (route === 'settings' && !document.getElementById('modal')) rerender(); });
}
/* Who it can help, who already has a number waiting, and who has neither a number nor an address */
function lookWho() {
  const open = f => new Set((typeof enrichList === 'undefined' ? [] : enrichList).filter(r => r.field === f).map(r => r.contact_id)), ph = open('phone'), ad = open('address');
  const need = activeSOI().filter(c => c.tier !== '3rd+' && !c.paused && !allPhones(c).length), left = need.filter(c => !ph.has(c.id));
  return { need: need.length, waiting: need.length - left.length, ready: left.filter(c => (c.address || ad.has(c.id)) && !lookState.tried.has(c.id)).length, bare: left.filter(c => !c.address && !ad.has(c.id)).length };
}
function lookCard() {
  enrichPull(false); lookLoad();
  if (S.sample || !lookState.ok) return '';
  const s = lookState.set, w = lookWho(), linked = integState.connected.some(c => c.app === 'tracerfy'), people = n => `${n} ${n === 1 ? 'person' : 'people'}`;
  return `<div class="card" id="lookups"><h3>Automatic phone lookups <span class="tag${s.is_on ? ' good' : ''}">${s.is_on ? 'On' : 'Off'}</span></h3>
  <p class="small muted">Looks up 1st and 2nd tier people who have an address and no number, now and as you add them. ${LOOK_EACH * 100} cents for each person found, ${LOOK_EACH * 100} cents for each Do Not Call check, and nothing for a miss. Numbers wait for your tap on Today.</p>
  <ul class="small" style="padding-left:18px;display:grid;gap:4px;margin:8px 0"><li><b>Ready to look up:</b> ${people(w.ready)}, ${lookMoney(w.ready * LOOK_EACH * 2)} at most.</li>${w.waiting ? `<li><b>Number already found:</b> ${people(w.waiting)}, waiting for your tap on Today.</li>` : ''}${w.bare ? `<li><b>Need an address first:</b> ${people(w.bare)}. Tracerfy can't search by name alone.</li>` : ''}<li><b>This month:</b> ${lookMoney(lookState.spent)} of ${lookMoney(+s.monthly_cap)} used.</li></ul>
  <div class="inline"><label class="f" style="max-width:170px"><span>Most to spend a month ($)</span><input id="lookcap" inputmode="decimal" value="${esc(String(+s.monthly_cap))}"></label><button class="btn" data-act="look-cap">Save limit</button>
  ${s.is_on ? '<button class="btn" data-act="look-off">Turn off</button>' : `<button class="btn pri" data-act="look-on"${linked ? '' : ' disabled'}>Turn on</button>`}</div>${linked || s.is_on ? '' : '<p class="small muted" style="margin-top:6px">Connect Tracerfy under Integrations first.</p>'}</div>`;
}
async function lookSave(change) {
  const row = { ...change, updated_at: new Date().toISOString() };
  const { error } = lookState.set && lookState.set.fresh ? await sb.from('lookup_settings').insert({ owner_id: me.id, ...row }) : await sb.from('lookup_settings').update(row).eq('owner_id', me.id);
  if (error) { toast("That didn't save. Try again."); return false; }
  lookState.at = 0; lookLoad(true); return true;
}
document.addEventListener('click', e => {
  const a = e.target.closest('[data-act^="look-"]'); if (!a) return; e.preventDefault(); e.stopPropagation();
  const act = a.dataset.act, s = lookState.set; if (!s) return;
  if (act === 'look-off') { lookSave({ is_on: false }).then(ok => ok && toast('Lookups are off')); return; }
  const v = String($('#lookcap').value).replace(/[$,\s]/g, ''), cap = /^\d+(\.\d{1,2})?$/.test(v) ? +v : NaN;
  if (!(cap >= 0 && cap <= 200)) { toast('Enter a limit from $0 to $200'); return; }
  if (act === 'look-cap') { lookSave({ monthly_cap: cap }).then(ok => ok && toast(`Limit set to ${lookMoney(cap)} a month`)); return; }
  const w = lookWho();
  confirmBox(`Turn on automatic lookups? It uses your Tracerfy credits: up to ${lookMoney(Math.min(cap, w.ready * LOOK_EACH * 2))} now for ${w.ready} ${w.ready === 1 ? 'person' : 'people'}, then new 1st and 2nd tier people as you add them, never more than ${lookMoney(cap)} a month.`, 'Turn on', async () => {
    if (!await lookSave({ is_on: true, monthly_cap: cap })) return;
    toast('Lookups are on'); integFetch('/tracerfy/sync', { method: 'POST' }).catch(() => {});
  });
}, true);
