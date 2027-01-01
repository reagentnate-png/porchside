/* ============================================================
   Porchside integrations service (runs on the Porchside server, port 3003,
   behind Caddy at https://api.porchsidecrm.com/integrations/...).

   - Each agent signs in to Porchside as usual; the page sends their Porchside
     session token (a 15-minute JWT from Neon Auth) with each request.
   - An agent connects an app by pasting that app's key. The key is checked
     against the app, encrypted with INTEGRATIONS_KEY and stored in
     public.integration_secrets, which Porchside's public page cannot read.
   - Every few hours the service pulls each connected agent's data into
     public.social_sync, which the Social tab reads.
   - Sierra Interactive leads are pulled the same way, read only, into social_sync.sierra.
   - Every hour, lookup.mjs looks up missing phone numbers for agents who connected Tracerfy
     and turned lookups on, inside the monthly limit they set.
   - PostGrid calls /integrations/hooks/postgrid when a letter moves; postgrid.mjs checks its signature.
   - Keys are never sent back to the page. Nothing here posts or schedules.

   Environment (from /etc/porchside-integrations.env):
     DATABASE_URL        Postgres URL for the limited role porchside_server
     INTEGRATIONS_KEY    32 random bytes, base64
     NEON_AUTH_BASE_URL  https://ep-....neonauth....neon.tech/neondb/auth
     ALLOWED_ORIGINS     comma list, e.g. https://porchsidecrm.com,https://www.porchsidecrm.com
     PORT                default 3003
     PULL_EVERY_MINUTES  default 180
     POSTGRID_WEBHOOK_SECRET, PORCHSIDE_OWNER_ID  optional, both needed for PostGrid's letter updates
   ============================================================ */
import http from 'node:http';
import pg from 'pg';
import { createRemoteJWKSet, jwtVerify } from 'jose';
import { seal, open } from './crypto.mjs';
import { APPS as DEFAULT_APPS } from './apps.mjs';
import { createLookup, lookupDb } from './lookup.mjs';
import { createPostgridHook, mailDb } from './postgrid.mjs';

export function createService({ db, verify, apps = DEFAULT_APPS, origins = [], lookup = null, postgrid = null, log = console }) {
  const allowed = new Set(origins);
  const hits = new Map(); /* simple per-user limit: 30 writes a minute */
  const limited = uid => { const now = Date.now(), h = (hits.get(uid) || []).filter(t => now - t < 60000); h.push(now); hits.set(uid, h); return h.length > 30; };

  const send = (res, code, body, origin) => {
    const h = { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' };
    if (origin && allowed.has(origin)) Object.assign(h, { 'Access-Control-Allow-Origin': origin, Vary: 'Origin', 'Access-Control-Allow-Headers': 'Authorization, Content-Type', 'Access-Control-Allow-Methods': 'GET, POST, DELETE, OPTIONS', 'Access-Control-Max-Age': '600' });
    res.writeHead(code, h); res.end(body === undefined ? '' : JSON.stringify(body));
  };
  const readJson = req => new Promise((resolve, reject) => {
    let n = 0; const chunks = [];
    req.on('data', c => { n += c.length; if (n > 8192) { reject(Object.assign(new Error('Too large'), { status: 413 })); req.destroy(); } else chunks.push(c); });
    req.on('end', () => { try { resolve(chunks.length ? JSON.parse(Buffer.concat(chunks).toString('utf8')) : {}); } catch { reject(Object.assign(new Error('Bad JSON'), { status: 400 })); } });
    req.on('error', reject);
  });
  const readRaw = (req, max) => new Promise((resolve, reject) => {
    let n = 0, over = false; const chunks = [];
    req.on('data', c => { n += c.length; if (n > max) over = true; else chunks.push(c); });
    req.on('end', () => over ? reject(new Error('Too large')) : resolve(Buffer.concat(chunks).toString('utf8'))); req.on('error', reject);
  });
  const publicRow = r => ({ app: r.app, name: apps[r.app] ? apps[r.app].name : r.app, status: r.status, connectedAt: r.created_at, lastSyncAt: r.last_sync_at, lastError: r.last_error || null, brands: (r.meta && r.meta.brands || []).map(b => ({ id: b.id, label: b.label })) });

  async function pullOne(row) {
    const app = apps[row.app]; if (!app) return;
    try {
      const data = await app.pull(open(row.secret_enc), row.meta || {});
      await db.mergeSync(row.user_id, data);
      await db.markSync(row.user_id, row.app, null);
    } catch (e) {
      const msg = String(e && e.message || e).slice(0, 200);
      await db.markSync(row.user_id, row.app, msg);
      log.error(`pull ${row.app} for ${row.user_id}: ${msg}`);
    }
  }
  async function pullAll() { for (const row of await db.allSecrets()) await pullOne(row); }

  async function handle(req, res) {
    const origin = req.headers.origin || '';
    const url = new URL(req.url, 'http://local');
    const path = url.pathname.replace(/\/+$/, '');
    if (req.method === 'OPTIONS') return send(res, allowed.has(origin) ? 204 : 403, undefined, origin);
    /* PostGrid has no Porchside sign-in; its signature is the check */
    if (path === '/integrations/hooks/postgrid') {
      if (req.method !== 'POST') return send(res, 405, { error: 'Method not allowed' });
      let raw; try { raw = await readRaw(req, 2e6); } catch { return send(res, 413, { error: 'Too large' }); }
      const code = postgrid ? await postgrid(raw, req.headers['postgrid-signature']) : 503;
      return send(res, code, { ok: code === 200 });
    }
    if (path === '/integrations/health') return send(res, 200, { ok: true, service: 'porchside-integrations', apps: Object.keys(apps), postgrid: !!postgrid }, origin);
    if (origin && !allowed.has(origin)) return send(res, 403, { error: 'Origin not allowed' });
    /* every other route needs a signed-in Porchside account */
    const m = String(req.headers.authorization || '').match(/^Bearer\s+(.+)$/i);
    let uid = null; try { uid = m ? await verify(m[1]) : null; } catch { uid = null; }
    if (!uid) return send(res, 401, { error: 'Sign in to Porchside again.' }, origin);
    try {
      if (req.method === 'GET' && path === '/integrations/status') {
        const rows = await db.userSecrets(uid);
        return send(res, 200, { apps: Object.entries(apps).map(([k, a]) => ({ app: k, name: a.name, fields: a.fields })), connected: rows.map(publicRow) }, origin);
      }
      const am = path.match(/^\/integrations\/([a-z]+)(\/sync)?$/);
      const app = am && apps[am[1]];
      if (!app) return send(res, 404, { error: 'Not found' }, origin);
      if (limited(uid)) return send(res, 429, { error: 'Too many tries. Wait a minute.' }, origin);
      if (req.method === 'POST' && !am[2]) {
        const body = await readJson(req);
        const creds = {}; for (const f of app.fields) { const v = String(body[f] ?? '').trim().slice(0, 500); if (v || !(app.optional || []).includes(f)) creds[f] = v; }
        let checked;
        try { checked = await app.check(creds); }
        catch (e) {
          const msg = e.status === 400 ? e.message : [401, 403].includes(e.status) ? `${app.name} didn't accept that key. Check it and try again.` : `Porchside couldn't reach ${app.name} just now. Try again in a few minutes.`;
          return send(res, e.status === 400 || [401, 403].includes(e.status) ? 400 : 502, { error: msg }, origin);
        }
        await db.saveSecret(uid, am[1], seal(creds), checked.meta || {});
        const row = (await db.userSecrets(uid)).find(r => r.app === am[1]);
        if (row) await pullOne(row);
        const fresh = (await db.userSecrets(uid)).find(r => r.app === am[1]);
        return send(res, 200, { connected: fresh ? publicRow(fresh) : null }, origin);
      }
      if (req.method === 'POST' && am[2]) {
        const row = (await db.userSecrets(uid)).find(r => r.app === am[1]);
        if (!row) return send(res, 404, { error: 'Not connected' }, origin);
        await pullOne(row);
        const fresh = (await db.userSecrets(uid)).find(r => r.app === am[1]);
        /* runs on by itself; does nothing unless this person has lookups turned on */
        if (am[1] === 'tracerfy' && lookup) lookup.run(uid).catch(e => log.error(e));
        return send(res, 200, { connected: publicRow(fresh) }, origin);
      }
      if (req.method === 'DELETE' && !am[2]) { await db.deleteSecret(uid, am[1]); await db.clearSync(uid, am[1]); return send(res, 200, { ok: true }, origin); }
      return send(res, 405, { error: 'Method not allowed' }, origin);
    } catch (e) {
      log.error(e);
      return send(res, e.status && e.status < 500 ? e.status : 500, { error: e.status && e.status < 500 ? e.message : 'Something went wrong on the Porchside server.' }, origin);
    }
  }
  return { handle, pullAll };
}

/* ---------- database (limited role porchside_server) ---------- */
export function pgDb(pool) {
  const SYNC_KEYS = { metricool: ['scheduled', 'metricoolAt'], descript: ['descript', 'descriptAt'], tracerfy: ['tracerfy'], sierra: ['sierra'] };
  return {
    allSecrets: async () => (await pool.query('select * from public.integration_secrets where status = $1', ['connected'])).rows,
    userSecrets: async uid => (await pool.query('select * from public.integration_secrets where user_id = $1 order by app', [uid])).rows,
    saveSecret: (uid, app, enc, meta) => pool.query(`insert into public.integration_secrets (user_id, app, secret_enc, meta, status, last_error, updated_at) values ($1,$2,$3,$4,'connected',null,now())
      on conflict (user_id, app) do update set secret_enc = excluded.secret_enc, meta = excluded.meta, status = 'connected', last_error = null, updated_at = now()`, [uid, app, enc, meta]),
    deleteSecret: (uid, app) => pool.query('delete from public.integration_secrets where user_id = $1 and app = $2', [uid, app]),
    markSync: (uid, app, err) => pool.query(`update public.integration_secrets set ${err ? 'last_error = $3' : 'last_sync_at = now(), last_error = null'}, updated_at = now() where user_id = $1 and app = $2`, err ? [uid, app, err] : [uid, app]),
    /* merge only this app's keys, so other writers of social_sync keep theirs */
    mergeSync: (uid, data) => pool.query(`insert into public.social_sync (user_id, data, updated_at) values ($1, $2, now())
      on conflict (user_id) do update set data = public.social_sync.data || excluded.data, updated_at = now()`, [uid, data]),
    clearSync: (uid, app) => { const ks = SYNC_KEYS[app] || []; return ks.length ? pool.query('update public.social_sync set data = data - $2::text[] where user_id = $1', [uid, ks]) : null; }
  };
}

export function neonVerifier(base) {
  const origin = new URL(base).origin;
  const JWKS = createRemoteJWKSet(new URL(base.replace(/\/+$/, '') + '/.well-known/jwks.json'));
  return async token => { const { payload } = await jwtVerify(token, JWKS, { algorithms: ['EdDSA'], issuer: origin, audience: origin }); return payload.sub ? String(payload.sub) : null; };
}

/* ---------- start ---------- */
if (process.argv[1] && import.meta.url === new URL('file://' + process.argv[1]).href) {
  for (const k of ['DATABASE_URL', 'INTEGRATIONS_KEY', 'NEON_AUTH_BASE_URL']) if (!process.env[k]) { console.error('Missing ' + k); process.exit(1); }
  const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL, max: 4, ssl: { rejectUnauthorized: true } });
  const lookup = createLookup({ db: lookupDb(pool), open });
  const { POSTGRID_WEBHOOK_SECRET: secret, PORCHSIDE_OWNER_ID: owner } = process.env;
  const postgrid = secret && owner ? createPostgridHook({ db: mailDb(pool), owner, secret }) : null;
  const svc = createService({ lookup, postgrid, db: pgDb(pool), verify: neonVerifier(process.env.NEON_AUTH_BASE_URL), origins: String(process.env.ALLOWED_ORIGINS || 'https://porchsidecrm.com,https://www.porchsidecrm.com').split(',').map(s => s.trim()).filter(Boolean) });
  const port = +process.env.PORT || 3003;
  http.createServer((req, res) => { svc.handle(req, res).catch(e => { console.error(e); try { res.writeHead(500); res.end(); } catch {} }); }).listen(port, '127.0.0.1', () => console.log('porchside-integrations on 127.0.0.1:' + port));
  const every = Math.max(30, +process.env.PULL_EVERY_MINUTES || 180) * 60000;
  setTimeout(() => svc.pullAll().catch(console.error), 60000);
  setInterval(() => svc.pullAll().catch(console.error), every);
  setTimeout(() => lookup.run().catch(console.error), 5 * 60000);
  setInterval(() => lookup.run().catch(console.error), 60 * 60000);
}
