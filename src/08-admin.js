/* ============================================================
   Admin portal (#/admin), only for profiles marked is_admin.
   The database functions check admin rights themselves, so hiding the
   switch isn't the lock. Admins see accounts, trials and plans, and a
   contact count, never anyone's contacts.
   ============================================================ */
function isAdmin() { return !!(typeof profile !== 'undefined' && profile && profile.is_admin); }
const PLAN_NAMES = { trial: 'Free trial', monthly: 'Monthly', quarterly: 'Quarterly', yearly: 'Yearly', founder: 'Founder' };
const PLAN_MRR = { monthly: 79, quarterly: 63, yearly: 39.92 };
let adminRows = null, adminErr = '', adminFilter = 'all', adminLoading = false;

async function loadAdmin() {
  if (adminLoading) return; adminLoading = true; adminErr = '';
  try {
    const { data, error } = await sb.rpc('admin_accounts');
    if (error) { adminErr = error.message || 'Could not load accounts.'; adminRows = adminRows || []; } else adminRows = data || [];
  } catch (e) { adminErr = e.message || String(e); adminRows = adminRows || []; }
  adminLoading = false;
  if (route === 'admin') rerender();
}
function acctStatus(r) {
  if (r.plan === 'founder') return { k: 'founder', t: 'Founder' };
  if (r.plan !== 'trial') return { k: 'paid', t: PLAN_NAMES[r.plan] || r.plan };
  const left = Math.ceil((new Date(r.trial_ends_at) - Date.now()) / 864e5);
  return left <= 0 ? { k: 'expired', t: 'Trial ended' } : { k: left <= 3 ? 'soon' : 'trial', t: `${left} day${left === 1 ? '' : 's'} left` };
}
const dayOf = iso => (iso ? niceDate(String(iso).slice(0, 10)) : '');

views.admin = (main) => {
  if (!isAdmin()) { go('today'); return; }
  renderAccountBar();
  if (adminRows === null) { main.innerHTML = `<div class="pad"><span class="kicker">Admin portal</span><h1>Porchside accounts</h1><p class="muted" style="margin-top:10px">Loading accounts…</p></div>`; loadAdmin(); return; }
  const st = adminRows.map(r => ({ r, s: acctStatus(r) }));
  const n = k => st.filter(x => x.s.k === k).length;
  const mrr = adminRows.reduce((t, r) => t + (PLAN_MRR[r.plan] || 0), 0);
  const week = adminRows.filter(r => Date.now() - new Date(r.created_at) < 7 * 864e5).length;
  const match = x => adminFilter === 'all' || x.s.k === adminFilter || (adminFilter === 'trial' && x.s.k === 'soon');
  const shown = st.filter(match);
  const titles = { all: 'All accounts', trial: 'On a free trial', expired: 'Trials ended', paid: 'Paying' };
  main.innerHTML = `<div class="pad admin">
  <div class="head"><div><span class="kicker">Admin portal</span><h1>Porchside accounts</h1><p class="muted" style="max-width:60ch;margin-top:6px">Everyone who has signed up, with their trial and plan. You can see how many contacts each agent has, never the contacts themselves.</p></div>
  <div class="inline"><button class="btn" data-act="adm-refresh">Refresh</button><a class="btn pri" href="#/today">Back to Porchside</a></div></div>
  ${adminErr ? `<div class="callout bad" style="margin-bottom:12px">${esc(adminErr)}</div>` : ''}
  <div class="tiles adm-tiles">
    <button class="tile${adminFilter === 'all' ? ' sel' : ''}" data-act="adm-filter" data-f="all"><b>${adminRows.length}</b><span>accounts, ${week} new this week</span></button>
    <button class="tile${adminFilter === 'trial' ? ' sel' : ''}" data-act="adm-filter" data-f="trial"><b>${n('trial') + n('soon')}</b><span>on a free trial, ${n('soon')} ending within 3 days</span></button>
    <button class="tile${adminFilter === 'expired' ? ' sel' : ''}" data-act="adm-filter" data-f="expired"><b>${n('expired')}</b><span>trials ended, not paying yet</span></button>
    <button class="tile${adminFilter === 'paid' ? ' sel' : ''}" data-act="adm-filter" data-f="paid"><b>$${Math.round(mrr).toLocaleString()}</b><span>a month from ${n('paid')} paying</span></button>
  </div>
  <h2>${titles[adminFilter]} <span class="muted small">${shown.length}</span>${adminFilter !== 'all' ? ` <button class="linkb small" data-act="adm-filter" data-f="all">Show all</button>` : ''}</h2>
  <div class="tablewrap"><table class="tbl adm-tbl"><thead><tr><th>Agent</th><th>Signed up</th><th>Email</th><th>Status</th><th>Picked</th><th class="n">Contacts</th><th>Last active</th><th>Plan</th><th></th></tr></thead><tbody>
  ${shown.map(({ r, s }) => `<tr>
    <td><b>${esc(r.name || '—')}</b>${r.is_admin ? ' <span class="ast a-founder">Admin</span>' : ''}<a class="small muted" style="display:block" href="mailto:${esc(r.email || '')}">${esc(r.email || '')}</a></td>
    <td>${dayOf(r.created_at)}</td>
    <td>${r.email_verified ? '<span class="ast a-paid">Confirmed</span>' : '<span class="ast a-soon">Not confirmed</span>'}</td>
    <td><span class="ast a-${s.k}">${esc(s.t)}</span></td>
    <td>${r.plan_interest ? esc(PLAN_NAMES[r.plan_interest] || r.plan_interest) : '<span class="muted">—</span>'}</td>
    <td class="n">${Number(r.contacts || 0).toLocaleString()}</td>
    <td>${r.last_saved ? dayOf(r.last_saved) : '<span class="muted">Never</span>'}</td>
    <td><select class="sm" data-adm-plan="${esc(r.id)}" aria-label="Plan for ${esc(r.email || '')}"${r.is_admin ? ' disabled title="Your own admin account stays on Founder"' : ''}>${Object.entries(PLAN_NAMES).map(([k, v]) => `<option value="${k}"${k === r.plan ? ' selected' : ''}>${v}</option>`).join('')}</select></td>
    <td><div class="adm-act">${r.plan === 'trial' ? `<button class="btn sm" data-act="adm-extend" data-id="${esc(r.id)}" data-email="${esc(r.email || '')}">Add 7 days</button>` : ''}</div></td></tr>`).join('') || `<tr><td colspan="9" class="empty">No accounts here.</td></tr>`}
  </tbody></table></div>
  <p class="small muted" style="margin-top:12px">When someone picks a plan at the end of their trial, you get an email. Set their plan here and they're back in right away. The monthly total counts quarterly as $63 and yearly as about $40 a month.</p></div>`;
};

document.addEventListener('click', async e => {
  const a = e.target.closest('[data-act^="adm-"]'); if (!a || !isAdmin()) return;
  if (a.dataset.act === 'adm-refresh') { adminRows = null; rerender(); }
  if (a.dataset.act === 'adm-filter') { adminFilter = a.dataset.f; rerender(); }
  if (a.dataset.act === 'adm-extend') {
    a.disabled = true;
    const { error } = await sb.rpc('admin_extend_trial', { target: a.dataset.id, days: 7 });
    if (error) { toast(error.message); a.disabled = false; return; }
    toast(`Added 7 days to ${a.dataset.email}'s trial`); loadAdmin();
  }
});
document.addEventListener('change', e => {
  const sel = e.target.closest('[data-adm-plan]'); if (!sel || !isAdmin()) return;
  const r = (adminRows || []).find(x => x.id === sel.dataset.admPlan); if (!r) return;
  const prev = r.plan, next = sel.value; sel.value = prev;
  confirmBox(`Change ${esc(r.email)} from ${esc(PLAN_NAMES[prev] || prev)} to ${esc(PLAN_NAMES[next])}?`, 'Change plan', async () => {
    const { error } = await sb.rpc('admin_set_plan', { target: r.id, new_plan: next });
    if (error) { toast(error.message); return; }
    toast(`${r.email} is now on ${PLAN_NAMES[next]}`); loadAdmin();
  });
});
