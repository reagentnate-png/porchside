/* What each app needs to connect, how a key is checked, and what the pull reads.
   Keys are only ever sent to the app's own API address below. */
const timeoutFetch = (url, opts = {}) => fetch(url, { ...opts, signal: AbortSignal.timeout(20000) });
async function getJson(url, headers) {
  const r = await timeoutFetch(url, { headers });
  const text = await r.text();
  let body; try { body = JSON.parse(text); } catch { body = null; }
  if (!r.ok) { const e = new Error((body && (body.message || body.error)) || ('HTTP ' + r.status)); e.status = r.status; throw e; }
  return body;
}
const clip = (s, n) => String(s ?? '').replace(/\s+/g, ' ').trim().slice(0, n);
const ymd = d => d.toISOString().slice(0, 10);

/* ---------- Metricool: API token + user id (Metricool's Advanced plan or above) ---------- */
const MC = 'https://app.metricool.com/api';
const mcHeaders = t => ({ 'X-Mc-Auth': t, Accept: 'application/json' });
export const metricool = {
  name: 'Metricool',
  fields: ['token', 'userId'],
  async check({ token, userId }) {
    if (!token || !/^\d{1,15}$/.test(String(userId || ''))) throw Object.assign(new Error('Enter your Metricool API token and your numeric user ID.'), { status: 400 });
    const list = await getJson(`${MC}/admin/simpleProfiles?userId=${encodeURIComponent(userId)}`, mcHeaders(token));
    const arr = Array.isArray(list) ? list : (list && Array.isArray(list.data) ? list.data : []);
    const brands = arr.map(b => ({ id: String(b.id ?? b.blogId ?? ''), label: clip(b.label ?? b.name ?? 'Brand', 80), timezone: clip(b.timezone || '', 40) })).filter(b => b.id).slice(0, 25);
    if (!brands.length) throw Object.assign(new Error('Metricool accepted the key but shows no brands for that user ID.'), { status: 400 });
    return { meta: { brands } };
  },
  /* Scheduled posts for the next 14 days across the agent's brands. The date parameter names follow
     Metricool's v2 scheduler; if Metricool names them differently the pull records the error instead. */
  async pull({ token, userId }, meta) {
    const now = new Date(), end = new Date(now.getTime() + 14 * 864e5), out = [];
    for (const b of (meta.brands || []).slice(0, 10)) {
      const tz = b.timezone || 'America/Detroit';
      const q = new URLSearchParams({ blogId: b.id, userId: String(userId), start: ymd(now) + 'T00:00:00', end: ymd(end) + 'T23:59:59', timezone: tz });
      const res = await getJson(`${MC}/v2/scheduler/posts?${q}`, mcHeaders(token));
      const posts = Array.isArray(res) ? res : (res && Array.isArray(res.data) ? res.data : []);
      for (const p of posts.slice(0, 200)) {
        const when = String((p.publicationDate && (p.publicationDate.dateTime || p.publicationDate)) || p.date || '');
        const m = when.match(/^(\d{4}-\d{2}-\d{2})(?:[T ](\d{2}:\d{2}))?/); if (!m) continue;
        const nets = (Array.isArray(p.providers) ? p.providers.map(x => x && (x.network || x.name || x)) : []).filter(x => typeof x === 'string').map(x => clip(x, 20));
        out.push({ date: m[1], time: m[2] || '', text: clip(p.text || p.title || 'Scheduled post', 140), nets, brand: b.label });
      }
    }
    out.sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time));
    return { scheduled: out.slice(0, 200), metricoolAt: new Date().toISOString() };
  }
};

/* ---------- Descript: API token for one Drive (App settings, API tokens) ---------- */
const DS = 'https://descriptapi.com/v1';
const dsHeaders = t => ({ Authorization: 'Bearer ' + t, Accept: 'application/json' });
export const descript = {
  name: 'Descript',
  fields: ['token'],
  async check({ token }) {
    if (!token) throw Object.assign(new Error('Enter your Descript API token.'), { status: 400 });
    await getJson(`${DS}/status`, dsHeaders(token));
    return { meta: {} };
  },
  async pull({ token }) {
    const res = await getJson(`${DS}/projects`, dsHeaders(token));
    const arr = Array.isArray(res) ? res : (res && Array.isArray(res.data) ? res.data : []);
    const projects = arr.map(p => ({ id: clip(p.id, 80), name: clip(p.name || 'Untitled project', 120), updated: clip(p.updated_at || p.updatedAt || '', 30) }))
      .filter(p => p.id).sort((a, b) => b.updated.localeCompare(a.updated)).slice(0, 20);
    return { descript: projects, descriptAt: new Date().toISOString() };
  }
};

/* ---------- Tracerfy: API key, for automatic contact lookups (see lookup.mjs). Checking it and reading the balance are free. ---------- */
const tracerfyBalance = async token => {
  const b = await getJson('https://tracerfy.com/v1/api/analytics/', { Authorization: 'Bearer ' + token, Accept: 'application/json', 'User-Agent': 'Porchside/1.0' });
  if (!b || typeof b.balance !== 'number') throw new Error("Tracerfy didn't show a credit balance");
  return b.balance;
};
export const tracerfy = {
  name: 'Tracerfy',
  fields: ['token'],
  async check({ token }) {
    if (!token) throw Object.assign(new Error('Enter your Tracerfy API key.'), { status: 400 });
    await tracerfyBalance(token);
    return { meta: {} };
  },
  async pull({ token }) { return { tracerfy: { credits: await tracerfyBalance(token), at: new Date().toISOString() } }; }
};

/* ---------- Sierra Interactive: the account's API key (Sierra: gear icon, Integrations, Sierra Interactive; admins only) ----------
   Read only. Pulls the account's leads (or only those assigned to one agent) so Porchside can work them.
   Sierra keeps every lead; Porchside never changes, reassigns or emails anyone in Sierra. */
const SI = 'https://api.sierrainteractivedev.com';
const siHeaders = k => ({ 'Sierra-ApiKey': k, 'Sierra-OriginatingSystemName': 'Porchside', Accept: 'application/json' });
const SI_MAX = 5000;
const siLeads = body => {
  const d = body && (body.data || body);
  return { leads: Array.isArray(d && d.leads) ? d.leads : [], total: d && typeof d.totalRecords === 'number' ? d.totalRecords : null, pages: d && typeof d.totalPages === 'number' ? d.totalPages : null };
};
const siEmail = e => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e) ? e.toLowerCase() : '';
function siLead(l) {
  const a = l.assignedTo || {};
  return {
    id: clip(l.id, 20), first: clip(l.firstName, 60), last: clip(l.lastName, 60),
    email: siEmail(clip(l.email, 120)), phone: clip(l.phone, 30),
    status: clip(l.leadStatus, 20), source: clip(l.source, 60),
    agent: clip([a.agentUserFirstName, a.agentUserLastName].filter(Boolean).join(' '), 80), agentEmail: siEmail(clip(a.agentUserEmail, 120)),
    tags: (Array.isArray(l.tags) ? l.tags : []).map(t => clip(t && (t.name || t.tagName || t), 40)).filter(Boolean).slice(0, 12),
    address: clip([l.streetAddress, l.city, l.state, l.zip].filter(Boolean).join(', '), 160),
    created: clip(l.creationDate, 30), updated: clip(l.updateDate, 30)
  };
}
export const sierra = {
  name: 'Sierra Interactive',
  fields: ['apiKey', 'agentEmail'],
  optional: ['agentEmail'],
  async check({ apiKey, agentEmail }) {
    if (!apiKey) throw Object.assign(new Error('Enter your Sierra API key.'), { status: 400 });
    const ae = String(agentEmail || '').trim();
    if (ae && !siEmail(ae)) throw Object.assign(new Error('That agent email doesn\'t look right. Leave it empty to bring in every lead.'), { status: 400 });
    const q = new URLSearchParams({ pageSize: '1', leadStatus: 'AllActive' }); if (ae) q.set('agentEmail', ae.toLowerCase());
    const r = siLeads(await getJson(`${SI}/leads/find?${q}`, siHeaders(apiKey)));
    return { meta: { total: r.total, agentEmail: ae.toLowerCase() } };
  },
  /* Every active lead (Sierra's AllActive), newest first, up to SI_MAX. */
  async pull({ apiKey, agentEmail }) {
    const out = []; let total = null;
    for (let page = 1; page <= SI_MAX / 100; page++) {
      const q = new URLSearchParams({ pageSize: '100', pageNumber: String(page), leadStatus: 'AllActive', includeTags: 'true', sortColumn: 'RegisteredDate', sortOrder: 'desc' });
      if (agentEmail) q.set('agentEmail', String(agentEmail).toLowerCase());
      const r = siLeads(await getJson(`${SI}/leads/find?${q}`, siHeaders(apiKey)));
      if (total == null) total = r.total;
      out.push(...r.leads.map(siLead).filter(l => l.id));
      if (r.leads.length < 100 || (r.pages != null && page >= r.pages)) break;
    }
    return { sierra: { leads: out, total: total ?? out.length, capped: (total ?? 0) > out.length, at: new Date().toISOString() } };
  }
};

export const APPS = { metricool, descript, tracerfy, sierra };
