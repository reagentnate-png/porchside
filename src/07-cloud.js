/* ============================================================
   Accounts, free trial and cloud sync (Neon: Managed Better Auth + Data API).
   Porchside has its own Neon project and database, separate from every other app.
   When CLOUD.authUrl is empty, Porchside runs as before: data in this browser only.
   These two addresses are public. Row-level security in the database makes sure
   each signed-in agent can read and write only their own rows.
   ============================================================ */
const CLOUD = { authUrl: 'https://ep-noisy-lake-bnma799m.neonauth.c-10.us-east-2.aws.neon.tech/neondb/auth', dataApiUrl: 'https://ep-noisy-lake-bnma799m.apirest.c-10.us-east-2.aws.neon.tech/neondb/rest/v1' };
const SITE_URL = 'https://porchsidecrm.com/';
const APP_URL = SITE_URL + 'app/';
const TRIAL_DAYS = 14;
const PLANS = { monthly: { name: 'Monthly', price: '$79 a month' }, quarterly: { name: 'Quarterly', price: '$189 every 3 months' }, yearly: { name: 'Yearly', price: '$479 a year' } };
/* Stripe payment links (Porchside Solo). Checkout happens on Stripe; the account's plan is switched in the admin portal. */
const PAY_LINKS = { monthly: 'https://buy.stripe.com/8x2cN6eo6a8Lfaj1jH3ks0d', quarterly: 'https://buy.stripe.com/fZu6oI6VEbcP6DN8M93ks0e', yearly: 'https://buy.stripe.com/8x2aEYbbU3Kngenfax3ks0f' };
const payUrl = k => PAY_LINKS[k] + '?' + new URLSearchParams({ ...(me && me.email ? { prefilled_email: me.email } : {}), ...(me && me.id ? { client_reference_id: String(me.id).replace(/[^A-Za-z0-9_-]/g, '').slice(0, 200) } : {}) });

const meName = () => me && ((me.user_metadata && (me.user_metadata.name || me.user_metadata.displayName)) || me.name || (profile && profile.name)) || '';
let sb = null, me = null, profile = null, cloudT = null, cloudBusy = false, cloudDirty = false, cloudLastSync = null;
const cloudOn = () => !!(CLOUD.authUrl && CLOUD.dataApiUrl);

const NEON_JS = 'https://cdn.jsdelivr.net/npm/@neondatabase/neon-js@0.9.0-beta/+esm';
async function loadNeon() {
  if (window.__neonjs) return window.__neonjs;
  try { window.__neonjs = await import(NEON_JS); return window.__neonjs; }
  catch (e) { throw new Error('Could not load the sign-in library. Check your connection and reload.'); }
}

/* ---------- trial ---------- */
function trialInfo() {
  if (!profile) return null;
  if (profile.plan && profile.plan !== 'trial') return { paid: true, plan: profile.plan };
  const ends = new Date(profile.trial_ends_at);
  const left = Math.ceil((ends - Date.now()) / 86400000);
  return { paid: false, left, ends, expired: left <= 0 };
}

/* ---------- cloud save ---------- */
const _localSave = save;
save = function () { _localSave(); if (me && cloudOn()) { cloudDirty = true; clearTimeout(cloudT); cloudT = setTimeout(pushCloud, 2500); } };
/* Several tabs, browsers or phones can have the same account open, and each keeps its own copy.
   So a save only goes through if nobody else has saved since this tab last loaded or saved. When
   someone has, their version is read first and the two are merged: each side's changes since that
   last shared copy are kept, person by person and field by field. Only where both sides changed
   the very same field does this tab's value win. */
let cloudBase = null, cloudAt = null, cloudChecked = 0, cloudChecking = null, cloudRedraw = false;
function cloudMark(row) { cloudBase = JSON.parse(JSON.stringify(row.data)); cloudAt = row.updated_at; cloudChecked = Date.now(); }
async function pushCloud() {
  if (!me || !cloudDirty) return;
  if (cloudBusy) { clearTimeout(cloudT); cloudT = setTimeout(pushCloud, 1500); return; }
  cloudBusy = true; let merged = false, saved = false;
  try {
    for (let i = 0; i < 6 && !saved; i++) {
      const data = JSON.parse(JSON.stringify(S)), at = new Date().toISOString(); cloudDirty = false;
      if (!cloudAt) { const { error } = await sb.from('workspaces').upsert({ user_id: me.id, data, updated_at: at }, { onConflict: 'user_id' }); if (error) throw error; cloudMark({ data, updated_at: at }); saved = true; break; }
      const { data: rows, error } = await sb.from('workspaces').update({ data, updated_at: at }).eq('user_id', me.id).eq('updated_at', cloudAt).select('updated_at');
      if (error) throw error;
      if (rows && rows.length) { cloudMark({ data, updated_at: rows[0].updated_at }); saved = true; break; }
      const row = await pullCloud(); if (!row || !row.data) { cloudAt = null; continue; }
      mergeCloud(row); merged = true;
    }
    if (!saved) throw new Error('Another tab kept saving at the same time');
    cloudLastSync = new Date(); setSyncBadge('Saved');
  } catch (e) { cloudDirty = true; setSyncBadge('Not saved yet, retrying'); clearTimeout(cloudT); cloudT = setTimeout(pushCloud, 15000); }
  finally { cloudBusy = false; }
  if (merged) cloudShow();
}
/* Has another tab or device saved since this one last looked? Then bring its changes in. */
function cloudFresh(maxAge = 10000) {
  if (!me || !cloudAt || cloudBusy || Date.now() - cloudChecked < maxAge) return Promise.resolve();
  if (!cloudChecking) cloudChecking = (async () => {
    const { data, error } = await sb.from('workspaces').select('updated_at').eq('user_id', me.id).maybeSingle();
    if (error || !data || !me || cloudBusy) return;
    cloudChecked = Date.now(); if (data.updated_at === cloudAt) return;
    cloudBusy = true;
    try { const row = await pullCloud(); if (row && row.data && me) { mergeCloud(row); cloudShow(); } } finally { cloudBusy = false; }
  })().catch(() => {}).finally(() => { cloudChecking = null; });
  return cloudChecking;
}
function mergeCloud(row) { mergeValue(S, cloudBase || {}, row.data); mergeActs(cloudBase || {}, row.data); cloudMark(row); _localSave(); }
/* The same Lofty item can arrive in two tabs at once; keep it once */
function mergeActs(base, theirs) {
  const had = new Set((base.acts || []).map(a => a.id)), other = new Map();
  for (const a of theirs.acts || []) if (a.lcid && !had.has(a.id)) other.set(a.lcid, a.id);
  if (other.size) S.acts = S.acts.filter(a => !(a.lcid && other.has(a.lcid) && other.get(a.lcid) !== a.id && !had.has(a.id)));
}
/* Redraw with what came in, but never under someone who is typing or has a window open */
function cloudShow() {
  const a = document.activeElement;
  if ($('#modal') || (a && /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName))) { cloudRedraw = true; return; }
  cloudRedraw = false; if (!document.body.classList.contains('authmode')) { rerender(); renderAccountBar(); }
}
document.addEventListener('focusout', () => { if (cloudRedraw) setTimeout(() => { if (cloudRedraw) cloudShow(); }, 300); });
document.addEventListener('visibilitychange', () => { if (!document.hidden) cloudFresh(2000); });
window.addEventListener('focus', () => cloudFresh(2000));
setInterval(() => { if (!document.hidden) { cloudFresh(60000); if (cloudRedraw) cloudShow(); } }, 2 * 60 * 1000);

/* Three-way merge. m = this tab (changed in place, so open cards keep working), b = the last copy both sides had, t = the newer saved copy */
const isRow = x => !!x && typeof x === 'object' && !Array.isArray(x);
function sameValue(a, b) {
  if (a === b) return true; if (!a || !b || typeof a !== 'object' || typeof b !== 'object' || Array.isArray(a) !== Array.isArray(b)) return false;
  if (Array.isArray(a)) return a.length === b.length && a.every((x, i) => sameValue(x, b[i]));
  for (const k in a) if (a[k] !== undefined && !sameValue(a[k], b[k])) return false;
  for (const k in b) if (b[k] !== undefined && a[k] === undefined) return false;
  return true;
}
const copyValue = x => x === undefined ? undefined : JSON.parse(JSON.stringify(x));
function mergeValue(m, b, t) {
  if (sameValue(t, b) || sameValue(m, t)) return m;
  if (isRow(m) && isRow(t)) {
    const was = isRow(b) ? b : {};
    for (const k of new Set([...Object.keys(m), ...Object.keys(t)])) {
      if (k === '__proto__') continue;
      if (t[k] === undefined) { if (was[k] !== undefined && sameValue(m[k], was[k])) delete m[k]; }
      else if (m[k] === undefined) { if (was[k] === undefined || !sameValue(t[k], was[k])) m[k] = copyValue(t[k]); }
      else m[k] = mergeValue(m[k], was[k], t[k]);
    }
    return m;
  }
  const mineSame = sameValue(m, b);
  if (Array.isArray(m) && Array.isArray(t)) {
    const out = mergeList(m, Array.isArray(b) ? b : [], t) || (mineSame ? copyValue(t) : null);
    if (out) { m.length = 0; for (const x of out) m.push(x); }
    return m;
  }
  return mineSame ? copyValue(t) : m;
}
/* Lists are merged row by row when every row can be told apart (by id, or plain unique values); otherwise returns null */
function rowMap(list) {
  const map = new Map();
  for (const x of list) { const k = isRow(x) ? (x.id != null ? 'id:' + x.id : x.leadId != null ? 'lead:' + x.leadId : null) : Array.isArray(x) || x == null ? null : typeof x + ':' + x; if (k === null || map.has(k)) return null; map.set(k, x); }
  return map;
}
function mergeList(m, b, t) {
  const M = rowMap(m), B = rowMap(b), T = rowMap(t); if (!M || !B || !T) return null;
  const keep = new Map();
  for (const [k, x] of M) { if (T.has(k)) keep.set(k, mergeValue(x, B.get(k), T.get(k))); else if (!B.has(k) || !sameValue(x, B.get(k))) keep.set(k, x); }
  for (const [k, x] of T) if (!M.has(k) && (!B.has(k) || !sameValue(x, B.get(k)))) keep.set(k, copyValue(x));
  /* Order: whoever moved things decides; the other side's new rows go after the row they followed */
  const shared = [...B.keys()].filter(k => M.has(k)), moved = [...M.keys()].filter(k => B.has(k)).some((k, i) => k !== shared[i]);
  const [first, second] = moved ? [M, T] : [T, M];
  const order = [...first.keys()].filter(k => keep.has(k)), placed = new Set(order); let prev = null, at = -1;
  for (const k of second.keys()) {
    if (!keep.has(k)) continue;
    if (!placed.has(k)) { at = prev === null ? 0 : order.indexOf(prev) + 1; order.splice(at, 0, k); placed.add(k); }
    prev = k;
  }
  return order.map(k => keep.get(k));
}
window.addEventListener('beforeunload', e => { if (cloudDirty && me) { pushCloud(); e.preventDefault(); e.returnValue = ''; } });
function setSyncBadge(t) { const b = $('#syncb'); if (b) b.textContent = t; }

async function pullCloud() {
  const { data, error } = await sb.from('workspaces').select('data, updated_at').eq('user_id', me.id).maybeSingle();
  if (error) throw error;
  return data;
}
async function loadProfile() {
  let { data, error } = await sb.from('profiles').select('*').eq('id', me.id).maybeSingle();
  if (error) throw error;
  if (!data) {
    /* First sign-in: the database fills in the 14-day trial itself; the app can only send id, name, email */
    const meta = me.user_metadata || {};
    let pi = null; try { pi = sessionStorage.getItem('ps-plan') || null; } catch (x) {}
    const ins = await sb.from('profiles').insert({ id: me.id, email: me.email, name: meName() || null, plan_interest: pi }).select('*').maybeSingle();
    if (ins.error) throw ins.error;
    data = ins.data;
  }
  profile = data;
}

/* ---------- auth screens ---------- */
function authShell(inner) {
  document.body.classList.add('authmode');
  let a = $('#auth'); if (!a) { a = document.createElement('div'); a.id = 'auth'; document.body.appendChild(a); }
  a.innerHTML = `<div class="auth-card"><a class="auth-brand" href="${SITE_URL}"><svg viewBox="0 0 32 32" aria-hidden="true"><circle cx="25.5" cy="19.5" r="6.5" fill="#D9A441" opacity=".25"/><path d="M5 15L15 6l10 9" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/><path d="M8 13v13h14V13" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linejoin="round"/><rect x="12" y="18" width="6" height="8" rx="1" fill="currentColor"/><circle cx="25.5" cy="19.5" r="3" fill="#D9A441"/></svg><b>Porchside</b></a>${inner}</div>`;
  return a;
}
function closeAuth() { document.body.classList.remove('authmode'); const a = $('#auth'); if (a) a.remove(); }
const planFromHash = () => { const m = location.hash.match(/plan=(monthly|quarterly|yearly)/); return m ? m[1] : ''; };

function showSignUp(msg) {
  const plan = planFromHash();
  const a = authShell(`<h1>Start your free trial</h1><p class="muted">14 days of everything. No card needed.${plan ? ` You picked <b>${PLANS[plan].name}</b> (${PLANS[plan].price}); you can change it later.` : ''}</p>
  <form id="authf" novalidate><label class="f"><span>Your name</span><input name="name" autocomplete="name" required></label>
  <label class="f"><span>Email</span><input name="email" type="email" autocomplete="email" required></label>
  <label class="f"><span>Password</span><input name="password" type="password" autocomplete="new-password" minlength="8" required><small class="muted">At least 8 characters.</small></label>
  <div class="auth-err" id="autherr" role="alert">${msg ? esc(msg) : ''}</div>
  <button class="btn pri big" type="submit">Create my account</button></form>
  <p class="auth-alt">Already have an account? <a href="#signin">Sign in</a></p>`);
  a.querySelector('#authf').onsubmit = async e => {
    e.preventDefault(); const f = Object.fromEntries(new FormData(e.target)); const err = $('#autherr'); err.textContent = '';
    if (!/\S+@\S+\.\S+/.test(f.email)) { err.textContent = 'Enter a valid email address.'; return; }
    if ((f.password || '').length < 8) { err.textContent = 'Use a password with at least 8 characters.'; return; }
    const btn = e.target.querySelector('button'); btn.disabled = true; btn.textContent = 'Creating your account…';
    try { sessionStorage.setItem('ps-plan', plan || ''); } catch (x) {}
    const email = f.email.trim();
    const { data, error } = await sb.auth.signUp({ email, password: f.password, options: { emailRedirectTo: APP_URL, data: { displayName: f.name.trim() } } });
    btn.disabled = false; btn.textContent = 'Create my account';
    if (error && !needsCode(error)) { err.textContent = /exist/i.test(error.message) ? 'An account already uses that email. Sign in instead.' : error.message; return; }
    if (error || !data.session) { showVerify(email, f.password); return; }
    afterSignIn(data.session.user);
  };
}
function showSignIn(msg) {
  const a = authShell(`<h1>Welcome back</h1><p class="muted">Sign in to your Porchside account.</p>
  <form id="authf" novalidate><label class="f"><span>Email</span><input name="email" type="email" autocomplete="email" required></label>
  <label class="f"><span>Password</span><input name="password" type="password" autocomplete="current-password" required></label>
  <div class="auth-err" id="autherr" role="alert">${msg ? esc(msg) : ''}</div>
  <button class="btn pri big" type="submit">Sign in</button></form>
  <p class="auth-alt"><a href="#reset">Forgot your password?</a> · New here? <a href="#signup">Start a free trial</a></p>`);
  a.querySelector('#authf').onsubmit = async e => {
    e.preventDefault(); const f = Object.fromEntries(new FormData(e.target)); const err = $('#autherr'); err.textContent = '';
    const btn = e.target.querySelector('button'); btn.disabled = true; btn.textContent = 'Signing in…';
    const { data, error } = await sb.auth.signInWithPassword({ email: f.email.trim(), password: f.password });
    btn.disabled = false; btn.textContent = 'Sign in';
    if (error && needsCode(error)) { showVerify(f.email.trim(), f.password, 'Confirm your email to finish signing in. We just sent you a new code.'); return; }
    if (error) { err.textContent = /invalid/i.test(error.message) ? 'That email and password don\'t match an account.' : error.message; return; }
    afterSignIn(data.user);
  };
}
/* Email confirmation: Neon emails a 6-digit code. The password is held only by this screen while it's open. */
const needsCode = e => e && (e.code === 'email_not_confirmed' || e.code === 'session_not_found' || /verif|confirm/i.test(e.message || ''));
function showVerify(email, password, note) {
  const a = authShell(`<h1>Confirm your email</h1><p class="muted">${note ? esc(note) : `We sent a 6-digit code to <b>${esc(email)}</b>.`} Enter it below. It can take a minute to arrive, so check your spam folder too.</p>
  <form id="authf" novalidate><label class="f"><span>Confirmation code</span><input name="code" inputmode="numeric" autocomplete="one-time-code" maxlength="8" required style="letter-spacing:.3em;font-size:1.3rem;text-align:center"></label>
  <div class="auth-err" id="autherr" role="alert"></div><button class="btn pri big" type="submit">Confirm and continue</button></form>
  <p class="auth-alt"><button class="linkb" id="resend" type="button">Send a new code</button> · <a href="#signin">Use a different account</a></p>`);
  a.querySelector('#authf').onsubmit = async e => {
    e.preventDefault(); const code = String(new FormData(e.target).get('code') || '').replace(/\D/g, ''); const err = $('#autherr'); err.textContent = '';
    if (code.length < 6) { err.textContent = 'Enter the 6-digit code from the email.'; return; }
    const btn = e.target.querySelector('button'); btn.disabled = true; btn.textContent = 'Confirming…';
    const v = await sb.auth.verifyOtp({ email, token: code, type: 'signup' });
    if (v.error && !/session/i.test(v.error.message || '')) { btn.disabled = false; btn.textContent = 'Confirm and continue'; err.textContent = /invalid|expired|otp/i.test(v.error.message || '') ? 'That code is wrong or has expired. Try again or send a new one.' : v.error.message; return; }
    let user = v.data && v.data.session && v.data.session.user;
    if (!user) { const s2 = await sb.auth.signInWithPassword({ email, password }); if (s2.error) { btn.disabled = false; btn.textContent = 'Confirm and continue'; err.textContent = s2.error.message; return; } user = s2.data.user; }
    password = null; afterSignIn(user);
  };
  a.querySelector('#resend').onclick = async () => { const r = await sb.auth.signInWithPassword({ email, password }); if (r.data && r.data.user) { password = null; afterSignIn(r.data.user); return; } toast('New code sent to ' + email); };
}
function showReset() {
  const a = authShell(`<h1>Reset your password</h1><p class="muted">We'll email you a link to set a new one.</p>
  <form id="authf"><label class="f"><span>Email</span><input name="email" type="email" autocomplete="email" required></label><div class="auth-err" id="autherr" role="alert"></div><button class="btn pri big" type="submit">Send reset link</button></form>
  <p class="auth-alt"><a href="#signin">Back to sign in</a></p>`);
  a.querySelector('#authf').onsubmit = async e => {
    e.preventDefault(); const email = new FormData(e.target).get('email').trim();
    const { error } = await sb.auth.resetPasswordForEmail(email, { redirectTo: APP_URL + '#newpass' });
    if (error) { $('#autherr').textContent = error.message; return; }
    authShell(`<h1>Check your email</h1><p>If an account uses <b>${esc(email)}</b>, a reset link is on its way.</p><p class="auth-alt"><a href="#signin">Back to sign in</a></p>`);
  };
}
/* The reset email's link comes back here with ?token=... (in the address or after #newpass).
   Neon Auth (Better Auth) sets the new password with resetPassword({ newPassword, token });
   updateUser can't change a password. */
function resetParams() {
  const q = new URLSearchParams(location.search), h = location.hash.split('?')[1] || '', hq = new URLSearchParams(h);
  return { token: q.get('token') || hq.get('token') || '', error: q.get('error') || hq.get('error') || '' };
}
function showNewPassword() {
  const { token, error: linkErr } = resetParams();
  if (!token) {
    authShell(`<h1>That reset link didn't work</h1><p class="muted">${linkErr ? 'The link has expired or was already used.' : 'This page needs the link from your reset email.'} Ask for a new one and use the newest email.</p><p class="auth-alt"><a href="#reset">Send a new reset link</a> · <a href="#signin">Back to sign in</a></p>`);
    return;
  }
  const a = authShell(`<h1>Choose a new password</h1><form id="authf"><label class="f"><span>New password</span><input name="password" type="password" autocomplete="new-password" minlength="8" required></label><div class="auth-err" id="autherr" role="alert"></div><button class="btn pri big" type="submit">Save password</button></form>`);
  a.querySelector('#authf').onsubmit = async e => {
    e.preventDefault(); const pw = new FormData(e.target).get('password'); const err = $('#autherr'); err.textContent = '';
    if (pw.length < 8) { err.textContent = 'Use at least 8 characters.'; return; }
    const btn = e.target.querySelector('button'); btn.disabled = true; btn.textContent = 'Saving…';
    let r; try { r = await sb.auth.getBetterAuthInstance().resetPassword({ newPassword: pw, token }); } catch (x) { r = { error: x }; }
    btn.disabled = false; btn.textContent = 'Save password';
    if (r && r.error) { const m = String(r.error.message || r.error.code || r.error); err.textContent = /token|expired|invalid/i.test(m) ? 'This reset link has expired or was already used. Send a new one from Forgot your password.' : m; return; }
    history.replaceState(null, '', location.pathname + '#signin');
    showSignIn('Your password is saved. Sign in with it now.');
  };
}
function planGrid() {
  return `<div class="paygrid">${Object.entries(PLANS).map(([k, p]) => `<div class="payc${k === 'yearly' ? ' best' : ''}"><b>${p.name}</b><span>${p.price}</span><a class="btn ${k === 'yearly' ? 'pri' : ''}" href="${esc(payUrl(k))}">Choose ${p.name}</a></div>`).join('')}</div>
  <p class="small muted" style="margin-top:14px">Checkout is on Stripe, with your account email filled in. Once you've paid, your account moves to your plan, usually the same day. Questions? <a href="mailto:nate@reagentnathaniel.com">nate@reagentnathaniel.com</a></p>`;
}
function showPaywall() {
  const a = authShell(`<h1>Your free trial has ended</h1><p class="muted">Thanks for trying Porchside. Pick a plan to keep your daily relationship desk running. Your contacts and history are safe in your account.</p>
  ${planGrid()}
  <p class="auth-alt"><button class="linkb" id="pw-export">Download my contacts</button> · <button class="linkb" id="pw-out">Sign out</button></p>`);
  a.querySelector('#pw-export').onclick = () => exportContacts(S.contacts);
  a.querySelector('#pw-out').onclick = signOut;
}
function showPlans() {
  const a = authShell(`<h1>Choose your plan</h1><p class="muted">Your trial keeps running until it ends, so nothing changes today except that you're set for after it.</p>
  ${planGrid()}
  <p class="auth-alt"><button class="linkb" id="pl-back">Back to Porchside</button></p>`);
  a.querySelector('#pl-back').onclick = () => { closeAuth(); render(); renderAccountBar(); };
}
function showPaid(plan, expired) {
  const p = PLANS[plan] || { name: 'your' };
  const a = authShell(`<h1>Thank you, your payment went through</h1><p class="muted">Your account is moving to the <b>${esc(p.name)}</b> plan. That usually happens the same day, and Stripe has emailed you a receipt.</p>
  ${expired ? `<p class="muted">Your trial has ended, so Porchside opens as soon as the plan is switched on. Reload this page later, or email <a href="mailto:nate@reagentnathaniel.com">nate@reagentnathaniel.com</a> if it takes longer than a day.</p><p class="auth-alt"><button class="linkb" id="pd-out">Sign out</button></p>` : `<p class="auth-alt"><button class="btn pri" id="pd-go">Go to Porchside</button></p>`}`);
  const go = a.querySelector('#pd-go'); if (go) go.onclick = () => { location.hash = '#/today'; closeAuth(); render(); renderAccountBar(); };
  const out = a.querySelector('#pd-out'); if (out) out.onclick = signOut;
}
document.addEventListener('click', e => { if (e.target.closest('[data-act="choose-plan"]')) showPlans(); });

/* ---------- a new account's empty workspace ---------- */
function blankWorkspace() {
  const tpl = sampleData();
  const settings = DEFAULT_SETTINGS();
  settings.home = { label: 'Set your office in Settings', lat: 39.8283, lng: -98.5795 }; /* centre of the US until the agent sets their own */
  settings.rhythmStart = today();
  return { v: tpl.v, sample: false, settings, contacts: [], expireds: [], deals: [], acts: [], enroll: [], events: [],
    plans: (tpl.plans || []).map(p => ({ ...p, id: uid() })) };
}

/* ---------- after sign-in: load the account's workspace ---------- */
async function afterSignIn(user) {
  me = user;
  authShell(`<h1>Opening your Porchside…</h1><p class="muted">Loading your sphere.</p>`);
  try {
    await loadProfile();
    const row = await pullCloud();
    if (row && row.data && row.data.v) {
      cloudMark(row); S = row.data; S.settings = deepMerge(DEFAULT_SETTINGS(), S.settings || {});
      for (const k of ['contacts', 'expireds', 'deals', 'plans', 'enroll', 'acts', 'events']) S[k] = S[k] || [];
      if (fixContactPhones()) { cloudDirty = true; setTimeout(pushCloud, 3000); }
    } else {
      /* A brand-new account always starts empty. Nothing is carried over from this browser or from any
         other account: only the built-in touch-plan templates and default settings. */
      S = blankWorkspace();
      const name = meName(); if (name) S.settings.agent = name;
      cloudDirty = true; await pushCloud();
    }
    _localSave(); localStorage.setItem(KEY + '-owner', me.id);
  } catch (e) { authShell(`<h1>We couldn't open your account</h1><p class="muted">${esc(e.message || String(e))}</p><p class="auth-alt"><a href="#signin" onclick="location.reload()">Try again</a></p>`); return; }
  const t = trialInfo();
  const paidM = location.hash.match(/^#paid\?plan=(monthly|quarterly|yearly)/);
  if (paidM && !(t && t.paid)) { showPaid(paidM[1], !!(t && t.expired)); return; }
  if (t && !t.paid && t.expired) { showPaywall(); return; }
  closeAuth(); if (!/^#\//.test(location.hash)) location.hash = '#/today';
  render(); renderAccountBar();
}

async function signOut() {
  for (let i = 0; i < 20 && (cloudDirty || cloudBusy); i++) { await pushCloud(); if (cloudDirty || cloudBusy) await new Promise(r => setTimeout(r, 300)); }
  const uid0 = me && me.id;
  await sb.auth.signOut(); me = null; profile = null;
  /* Leave nothing of this account in the browser: its data copy and its Lofty relay link */
  try { localStorage.removeItem(KEY); localStorage.removeItem(KEY + '-owner'); if (uid0) localStorage.removeItem('porchside-relay:' + uid0); localStorage.removeItem('porchside-relay'); } catch (e) {}
  location.href = SITE_URL;
}

function renderAccountBar() {
  const foot = $('.rail-foot'); if (!foot || !me) return;
  const t = trialInfo();
  const admin = !!(profile && profile.is_admin);
  foot.innerHTML = `${admin ? `<div class="modesw" role="group" aria-label="Switch view"><a href="#/today" class="${route !== 'admin' ? 'on' : ''}">Porchside</a><a href="#/admin" class="${route === 'admin' ? 'on' : ''}">Admin portal</a></div>` : ''}<div class="acct"><b>${esc(meName() || me.email)}</b><span class="small">${esc(me.email)}</span>
  ${admin ? `<span class="trialb paid">Founder · admin</span>` : t && !t.paid ? `<span class="trialb${t.left <= 3 ? ' soon' : ''}">${t.left} day${t.left === 1 ? '' : 's'} left in your free trial</span><button class="linkb small" data-act="choose-plan">Choose a plan</button>` : t ? `<span class="trialb paid">${esc((PLANS[t.plan] || { name: t.plan }).name)} plan</span>` : ''}
  <span class="small muted" id="syncb">${cloudLastSync ? 'Saved' : 'Synced to your account'}</span>
  <button class="linkb small" data-act="sign-out">Sign out</button></div>`;
}
document.addEventListener('click', e => { const a = e.target.closest('[data-act="sign-out"]'); if (a) signOut(); });

/* ---------- boot ---------- */
async function boot() {
  if (!cloudOn()) { load(); render(); return; }
  let neon; try { neon = await loadNeon(); } catch (e) { load(); render(); toast(e.message); return; }
  sb = neon.createClient({ auth: { adapter: neon.SupabaseAuthAdapter(), url: CLOUD.authUrl }, dataApi: { url: CLOUD.dataApiUrl } });
  sb.auth.onAuthStateChange((ev) => { if (ev === 'PASSWORD_RECOVERY') showNewPassword(); });
  const { data } = await sb.auth.getSession();
  if (data && data.session && data.session.user) { await afterSignIn(data.session.user); return; }
  load(); /* keeps helpers working behind the sign-in screen */
  routeAuth();
}
function routeAuth() {
  if (me) return;
  const h = location.hash;
  if (/^#reset/.test(h)) showReset(); else if (/^#signin/.test(h)) showSignIn(); else if (/^#newpass/.test(h)) showNewPassword(); else showSignUp();
}
window.addEventListener('hashchange', () => { if (cloudOn() && !me) routeAuth(); });
