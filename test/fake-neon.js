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
export function SupabaseAuthAdapter() { return {}; }
export function createClient() { return {
  from,
  auth: {
    onAuthStateChange() {},
    async getSession() { return { data: { session } }; },
    async signUp({ email, password, options }) {
      if (Object.values(db.users).some(u => u.email === email)) return { error: { message: 'User already exists' } };
      const id = 'u' + Math.random().toString(36).slice(2); const user = { id, email, user_metadata: options.data };
      db.users[id] = { ...user, password }; persist(); const s = { user }; setSess(s); return { data: { session: s, user }, error: null };
    },
    async signInWithPassword({ email, password }) { const u = Object.values(db.users).find(x => x.email === email && x.password === password); if (!u) return { data: {}, error: { message: 'Invalid email or password' } }; const user = { id: u.id, email, user_metadata: u.user_metadata }; setSess({ user }); return { data: { user, session: { user } }, error: null }; },
    async signOut() { setSess(null); return {}; },
    async resetPasswordForEmail() { return {}; }, async updateUser() { return { data: { user: session.user } }; }
  } }; }
