/* Just enough of Google's REST APIs for the jobs. The refresh token stays on the server (mode 600). */
import { readFileSync } from 'node:fs';

export const SCOPES = [
  'https://www.googleapis.com/auth/gmail.readonly',
  'https://www.googleapis.com/auth/spreadsheets',
  'https://www.googleapis.com/auth/calendar.events'
];
export function google({ clientId, clientSecret, tokenFile, fetch = globalThis.fetch, wait = ms => new Promise(f => setTimeout(f, ms)) }) {
  let access = null, until = 0;
  async function token() {
    if (access && Date.now() < until) return access;
    const { refresh_token } = JSON.parse(readFileSync(tokenFile, 'utf8'));
    const r = await fetch('https://oauth2.googleapis.com/token', { method: 'POST', signal: AbortSignal.timeout(30000),
      body: new URLSearchParams({ client_id: clientId, client_secret: clientSecret, refresh_token, grant_type: 'refresh_token' }) });
    if (!r.ok) throw new Error(`Google sign-in no longer works (${r.status}). Run connect.mjs again.`);
    const b = await r.json(); access = b.access_token; until = Date.now() + (b.expires_in - 60) * 1000; return access;
  }
  async function api(url, { method = 'GET', body } = {}) {
    let r;
    for (let tries = 0; ; tries++) {
      r = await fetch(url, { method, signal: AbortSignal.timeout(30000), headers: { Authorization: 'Bearer ' + await token(), ...(body ? { 'Content-Type': 'application/json' } : {}) }, body: body ? JSON.stringify(body) : undefined });
      /* Google limits how fast mail can be read; a long read waits and carries on. Only reads are repeated. */
      const slow = r.status === 429 || r.status === 503 || (r.status === 403 && /rate|quota/i.test(await r.clone().text()));
      if (!slow || method !== 'GET' || tries >= 6) break;
      await wait(Math.min(70, 5 * 2 ** tries) * 1000);
    }
    if (!r.ok) throw new Error(`Google answered ${r.status} for ${new URL(url).pathname.split('/').slice(1, 4).join('/')}`);
    return r.json();
  }
  const G = 'https://gmail.googleapis.com/gmail/v1/users/me', S = 'https://sheets.googleapis.com/v4/spreadsheets', C = 'https://www.googleapis.com/calendar/v3/calendars/primary/events';
  const b64 = s => Buffer.from(String(s || ''), 'base64url').toString('utf8');
  const plain = p => {
    if (!p) return '';
    if (p.mimeType === 'text/plain' && p.body?.data) return b64(p.body.data);
    const parts = p.parts || [];
    const t = parts.map(plain).filter(Boolean).join('\n');
    if (t) return t;
    if (p.mimeType === 'text/html' && p.body?.data) return b64(p.body.data).replace(/<(style|script)[\s\S]*?<\/\1>/gi, ' ').replace(/<br\s*\/?>|<\/(p|div|tr|h\d)>/gi, '\n').replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/[ \t]+/g, ' ');
    return '';
  };
  const files = p => !p ? [] : [...(p.filename && p.body?.attachmentId ? [{ name: p.filename, id: p.body.attachmentId }] : []), ...(p.parts || []).flatMap(files)];
  return {
    attachment: async (messageId, id) => Buffer.from((await api(`${G}/messages/${messageId}/attachments/${id}`)).data, 'base64url'),
    async search(q, max = 50) {
      const ids = [];
      for (let page = ''; ids.length < max;) {
        const list = await api(`${G}/messages?maxResults=${Math.min(500, max - ids.length)}&q=${encodeURIComponent(q)}${page ? '&pageToken=' + page : ''}`);
        ids.push(...(list.messages || []).map(x => x.id));
        if (!(page = list.nextPageToken)) break;
      }
      const out = [];
      for (const id of ids) {
        const m = await api(`${G}/messages/${id}?format=full`);
        const h = n => (m.payload.headers.find(x => x.name.toLowerCase() === n) || {}).value || '';
        out.push({ id, threadId: m.threadId, subject: h('subject'), from: h('from'), at: new Date(+m.internalDate), labels: m.labelIds || [], text: plain(m.payload), files: files(m.payload) });
      }
      return out;
    },
    get: async (sheet, range) => (await api(`${S}/${sheet}/values/${encodeURIComponent(range)}`)).values || [],
    set: (sheet, range, values) => api(`${S}/${sheet}/values/${encodeURIComponent(range)}?valueInputOption=USER_ENTERED`, { method: 'PUT', body: { values } }),
    events: async (params) => (await api(`${C}?singleEvents=true&maxResults=250&${new URLSearchParams(params)}`)).items || [],
    addEvent: ev => api(`${C}?sendUpdates=none`, { method: 'POST', body: ev })
  };
}
