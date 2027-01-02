/* One-time Google sign-in. Prints a link; the owner opens it and presses Allow. Google sends the answer
   back to this server, which keeps the refresh token in TOKEN_FILE (mode 600) and shows it to nobody. */
import http from 'node:http';
import { randomBytes } from 'node:crypto';
import { writeFileSync } from 'node:fs';
import { SCOPES } from './google.mjs';

const { GOOGLE_CLIENT_ID: id, GOOGLE_CLIENT_SECRET: secret, TOKEN_FILE: file, JOBS_EMAIL: email } = process.env;
const redirect = 'https://api.porchsidecrm.com/jobs/oauth', state = randomBytes(24).toString('hex');
const server = http.createServer(async (req, res) => {
  const u = new URL(req.url, 'http://local');
  const say = (code, t) => { res.writeHead(code, { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' }); res.end(t); };
  if (u.pathname !== '/jobs/oauth' || u.searchParams.get('state') !== state) return say(404, 'Not found');
  try {
    const r = await fetch('https://oauth2.googleapis.com/token', { method: 'POST', body: new URLSearchParams({ code: u.searchParams.get('code') || '', client_id: id, client_secret: secret, redirect_uri: redirect, grant_type: 'authorization_code' }) });
    const t = await r.json();
    if (!t.refresh_token) throw new Error('Google sent no long-term token. Start again.');
    const me = await (await fetch('https://gmail.googleapis.com/gmail/v1/users/me/profile', { headers: { Authorization: 'Bearer ' + t.access_token } })).json();
    if (String(me.emailAddress).toLowerCase() !== String(email).toLowerCase()) throw new Error('That was a different Google account. Nothing was saved.');
    writeFileSync(file, JSON.stringify({ refresh_token: t.refresh_token }), { mode: 0o600 });
    say(200, 'Connected. You can close this tab.'); console.log('Connected.'); setTimeout(() => process.exit(0), 300);
  } catch (e) { say(400, e.message); console.log(e.message); setTimeout(() => process.exit(1), 300); }
});
server.listen(3004, '127.0.0.1', () => {
  console.log('\nOpen this link, choose your own Google account, and press Allow:\n');
  console.log('https://accounts.google.com/o/oauth2/v2/auth?' + new URLSearchParams({ client_id: id, redirect_uri: redirect, response_type: 'code', scope: SCOPES.join(' '), access_type: 'offline', prompt: 'consent', login_hint: email, state }) + '\n');
});
setTimeout(() => { console.log('No answer in 15 minutes. Run it again.'); process.exit(1); }, 15 * 60e3);
