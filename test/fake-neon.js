/* In-memory stand-in for @neondatabase/neon-js (Supabase-style auth adapter + Data API), enough for Porchside's account flow.
   Mirrors the database rules: profiles get the trial from the server, nobody reads or writes another user's rows. */
const db = JSON.parse(localStorage.getItem('__fakedb') || '{"users":{},"profiles":{},"workspaces":{}}');
const persist = () => localStorage.setItem('__fakedb', JSON.stringify(db));
let session = JSON.parse(localStorage.getItem('__fakesess') || 'null');
const setSess = s => { session = s; localStorage.setItem('__fakesess', JSON.stringify(s)); };
function from(table) {
  const q = { _f: {}, _ins: null,
    select() { return q; }, eq(k, v) { q._f[k] = v; return q; },
    insert(row) { q._ins = row; return q; },
    async maybeSingle() {
      if (!session) return { data: null, error: { message: 'JWT required' } };
      if (q._ins) { const r = q._ins; if (r.id !== session.user.id) return { error: { message: 'RLS: not your row' } }; if (r.plan || r.trial_ends_at) return { error: { message: 'permission denied for column' } };
        db[table][r.id] = { ...r, plan: 'trial', trial_ends_at: new Date(Date.now() + (window.__trialDays ?? 14) * 864e5).toISOString() }; persist(); return { data: db[table][r.id], error: null }; }
      const key = q._f.id || q._f.user_id; if (key !== session.user.id) return { data: null, error: null };
      return { data: db[table][key] || null, error: null }; },
    async upsert(row) { if (!session || row.user_id !== session.user.id) return { error: { message: 'RLS: not your row' } }; db[table][row.user_id] = row; persist(); return { error: null }; } };
  return q;
}
const isAdm = () => session && db.profiles[session.user.id] && db.profiles[session.user.id].is_admin;
async function rpc(fn, args) {
  if (!session) return { error: { message: 'JWT required' } };
  if (!isAdm()) return { error: { message: 'Admins only' } };
  if (fn === 'admin_accounts') return { data: Object.values(db.profiles).map(p => ({ ...p, email_verified: !!(db.users[p.id] || {}).verified, contacts: ((db.workspaces[p.id] || {}).data || { contacts: [] }).contacts.length, last_saved: (db.workspaces[p.id] || {}).updated_at || null })), error: null };
  if (fn === 'admin_set_plan') { db.profiles[args.target].plan = args.new_plan; persist(); return { error: null }; }
  if (fn === 'admin_extend_trial') { const p = db.profiles[args.target]; p.trial_ends_at = new Date(Math.max(Date.now(), new Date(p.trial_ends_at)) + args.days * 864e5).toISOString(); persist(); return { data: p.trial_ends_at, error: null }; }
  return { error: { message: 'unknown fn' } };
}
export function SupabaseAuthAdapter() { return {}; }
export function createClient() { return {
  from, rpc,
  auth: {
    async verifyOtp({ email, token }) { const u = Object.values(db.users).find(x => x.email === email); if (!u || token !== '123456') return { data: {}, error: { message: 'Invalid OTP' } }; u.verified = true; persist(); const user = { id: u.id, email, user_metadata: u.user_metadata }; setSess({ user }); return { data: { user, session: { user } }, error: null }; },
    onAuthStateChange() {},
    async getSession() { return { data: { session } }; },
    async signUp({ email, password, options }) {
      if (Object.values(db.users).some(u => u.email === email)) return { error: { message: 'User already exists' } };
      const id = 'u' + Math.random().toString(36).slice(2); const user = { id, email, user_metadata: options.data };
      db.users[id] = { ...user, password, verified: false }; persist(); return { data: { user: null, session: null }, error: { code: 'session_not_found', message: 'Failed to retrieve user session' } };
    },
    async signInWithPassword({ email, password }) { const u = Object.values(db.users).find(x => x.email === email && x.password === password); if (!u) return { data: {}, error: { message: 'Invalid email or password' } }; if (!u.verified) return { data: {}, error: { code: 'email_not_confirmed', message: 'Email not verified' } }; const user = { id: u.id, email, user_metadata: u.user_metadata }; setSess({ user }); return { data: { user, session: { user } }, error: null }; },
    async signOut() { setSess(null); return {}; },
    async resetPasswordForEmail() { return {}; }, async updateUser() { return { data: { user: session.user } }; }
  } }; }
