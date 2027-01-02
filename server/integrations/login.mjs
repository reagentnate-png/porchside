/* Asks for Neon's connection string, turns on the limited porchside_server login with a password made
   here, checks it works, and prints that login's address for install.sh to save. What you paste is used
   once and never saved, shown or put in an error: every failure below is one of our own messages. */
import { randomBytes } from 'node:crypto';
import { pathToFileURL } from 'node:url';

const CTRL = /\x1b\[[0-9;?]*[ -/]*[@-~]|\x1b./g;
const ADDR = /postgres(?:ql)?:\/\/([^:@\/\s'"]+)(?::([^@\s'"]*))?@([a-z0-9.-]+)(?::(\d+))?\/([a-z0-9_-]+)/i;
const WHERE = 'In Neon, open the porchside project, click Connect, and use the copy button there.';
const dec = s => { try { return decodeURIComponent(s); } catch { return s; } };

/* Finds the address in whatever was pasted: psql '...', DATABASE_URL="...", line breaks, terminal paste marks */
export function findAddress(raw) {
  const s = String(raw).replace(CTRL, '').replace(/[\u200b-\u200d\u2060\ufeff]/g, '').replace(/[\u2018\u2019\u201c\u201d]/g, "'");
  const m = s.match(ADDR) || s.replace(/\s+/g, '').match(ADDR);
  if (!m) return { problem: /postgres(ql)?:\/\//i.test(s) ? `That address is cut off or missing a part. ${WHERE}` : s.trim() ? `That isn't a connection string. It starts with postgresql://. ${WHERE}` : 'Nothing was pasted.' };
  const user = dec(m[1]), password = dec(m[2] || '');
  if (!password || /[*\u2022\u25cf]{3,}/.test(password) || /^[\[<{(].*[\])>}]$|^(your_?)?password$/i.test(password)) return { problem: 'The password in it is hidden or missing. In Neon\'s Connect box, click Show password first, then copy.' };
  if (user !== 'neondb_owner') return { problem: 'That\'s for a different role. In Neon\'s Connect box, set Role to neondb_owner, then copy.' };
  return { user, password, host: m[3].toLowerCase().replace(/^([a-z0-9-]+?)-pooler\./, '$1.'), port: +m[4] || 5432, database: m[5] };
}
/* One plain sentence for a failure. Never the error's own text, which can hold the address. */
export function explain(e) {
  const c = String((e && e.code) || ''), t = String((e && e.message) || '');
  if (c === 'NO_ROLE') return 'That\'s a different Neon project or branch. Pick the porchside project and its main branch, then copy again.';
  if (c === '28P01' || c === '28000' || /password authentication failed/i.test(t)) return 'Neon refused that login. The password may have been changed or not fully copied. Click Show password, then copy again.';
  if (c === '3D000' || /database .* does not exist/i.test(t)) return 'That database isn\'t there. In Neon\'s Connect box, set Database to neondb, then copy.';
  if (c === 'XX000' || /endpoint/i.test(t)) return 'Neon doesn\'t know that address. Pick the porchside project, then copy again.';
  if (c === '42501') return 'That role isn\'t allowed to do this. Set Role to neondb_owner, then copy.';
  if (['ENOTFOUND', 'EAI_AGAIN'].includes(c)) return 'The server can\'t find that Neon address. It may be cut off. Copy it again.';
  if (['ETIMEDOUT', 'ECONNREFUSED', 'ECONNRESET', 'EHOSTUNREACH', 'ENETUNREACH'].includes(c) || /timeout|terminated/i.test(t)) return 'The server couldn\'t reach Neon just now. Nothing is wrong with what you pasted. Try it again.';
  if (c === 'NEW_LOGIN') return 'Neon took the change, but the new login isn\'t ready yet. Paste the same string again in a minute.';
  return `Something else stopped it (code ${/^[A-Z0-9_]{3,40}$/i.test(c) ? c : 'unknown'}). Tell Claude that code.`;
}
const sleep = ms => new Promise(r => setTimeout(r, ms));
export async function makeLogin(Client, a, { ssl = { rejectUnauthorized: true }, tries = 8, pause = 4000 } = {}) {
  const open = async (user, password) => { const c = new Client({ host: a.host, port: a.port, database: a.database, user, password, ssl, connectionTimeoutMillis: 20000 }); c.on('error', () => {}); try { await c.connect(); } catch (e) { c.end().catch(() => {}); throw e; } return c; };
  const pw = randomBytes(24).toString('hex'), own = await open(a.user, a.password);
  try {
    const { rows } = await own.query("select exists(select 1 from pg_roles where rolname = 'porchside_server') and to_regclass('public.integration_secrets') is not null as here");
    if (!rows[0].here) throw Object.assign(new Error('x'), { code: 'NO_ROLE' });
    await own.query(`alter role porchside_server with login password '${pw}'`);
  } finally { await own.end().catch(() => {}); }
  for (let i = 0; i < tries; i++) {
    try { const t = await open('porchside_server', pw); try { await t.query('select count(*) from public.integration_secrets'); } finally { await t.end().catch(() => {}); } return `postgresql://porchside_server:${pw}@${a.host}${a.port === 5432 ? '' : ':' + a.port}/${a.database}?sslmode=verify-full`; }
    catch { if (i < tries - 1) await sleep(pause); }
  }
  throw Object.assign(new Error('x'), { code: 'NEW_LOGIN' });
}
/* Reads one hidden paste. Waits for the line to go quiet, so a paste with line breaks is taken whole. */
export function ask(question, input = process.stdin, out = process.stderr) {
  return new Promise((resolve, reject) => {
    let s = '', timer = null; out.write(question); if (input.isTTY) input.setRawMode(true); input.setEncoding('utf8'); input.resume();
    const done = (fn, v) => { clearTimeout(timer); input.off('data', on); input.off('end', end); if (input.isTTY) input.setRawMode(false); input.pause(); out.write('\n'); fn(v); };
    const end = () => done(s ? resolve : reject, s || new Error('closed'));
    const on = d => {
      if (d === '\x03' || d === '\x04') return done(reject, new Error('stopped'));
      for (const ch of d) { if (ch === '\x7f' || ch === '\b') s = s.slice(0, -1); else s += ch; }
      clearTimeout(timer); if (/[\r\n]/.test(s) && /[\r\n](\x1b\[201~)?$/.test(s)) timer = setTimeout(() => done(resolve, s), 500);
    };
    input.on('data', on); input.on('end', end);
  });
}
async function main() {
  const say = t => process.stderr.write(t + '\n'); let pg;
  try { pg = (await import('pg')).default; } catch { say("The database tool didn't install on this server. Run the same command again."); process.exit(1); }
  say('\nIn Neon, open the porchside project, click Connect, click Show password, then copy the connection string.');
  const test = process.env.PORCHSIDE_LOGIN_TEST === '1' ? { ssl: false, tries: 2, pause: 50 } : {};
  for (let i = 1; i <= 3; i++) {
    let raw; try { raw = await ask("Paste it here, then press Enter (it won't show): "); } catch { say('Stopped. Nothing was changed.'); process.exit(1); }
    const a = findAddress(raw); raw = '';
    if (a.problem) say(a.problem);
    else { say('Got it. Checking with Neon...'); try { const url = await makeLogin(pg.Client, a, test); say('Database login works.'); process.stdout.write(url); process.exit(0); } catch (e) { say(explain(e)); } }
    say(i < 3 ? `\nLet's try that again (${i + 1} of 3).` : '\nThat was the third try. Nothing was saved. Run the same command again when you\'re ready.');
  }
  process.exit(1);
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main().catch(() => { process.stderr.write('Something unexpected stopped it. Nothing was saved.\n'); process.exit(1); });
