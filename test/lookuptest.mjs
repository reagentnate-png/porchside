/* Runs the lookup service against a local Postgres (port 5499) holding made-up people and a pretend Tracerfy. */
import { execFileSync } from 'node:child_process';
import assert from 'node:assert';
const L = await import('../server/integrations/lookup.mjs');
const lit = v => v === null || v === undefined ? 'NULL' : Array.isArray(v) ? `'{${v.join(',')}}'` : typeof v === 'number' ? String(v) : typeof v === 'boolean' ? String(v) : v instanceof Date ? `'${v.toISOString()}'` : `'${String(v).replace(/'/g, "''")}'`;
const run = (user, sql) => execFileSync('psql', ['-h', '/tmp', '-p', '5499', '-U', user, '-d', 'postgres', '-v', 'ON_ERROR_STOP=1', '-X', '-q', '-At', '-c', sql], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
const seen = new Set();
const pool = u => ({ async query(t, v = []) {
  if (u === 'porchside_server' && !seen.has(t)) { seen.add(t); run(u, `prepare x as ${t}`); }          /* checks that untyped parameters resolve */
  const s = t.replace(/\$(\d+)/g, (_, n) => lit(v[n - 1]));
  try {
    if (/^\s*select/i.test(t)) return { rows: JSON.parse(run(u, `select coalesce(json_agg(x),'[]') from (${s}) x`)) };
    if (/returning/i.test(t)) return { rows: JSON.parse(run(u, `with x as (${s}) select json_agg(x) from x`)) };
    run(u, s); return { rows: [] };
  } catch (e) { throw new Error(String(e.stderr || e.message)); }
} });
const own = sql => run('postgres', sql), one = sql => JSON.parse(own(`select coalesce(json_agg(x),'[]') from (${sql}) x`));
const U = 'u1', C = (id, o) => ({ id, first: 'Ann', last: 'Test' + id, tier: '1st', phone: '', address: `${id.replace(/\D/g, '')}1 Main St, Canton, MI 48187`, tags: '', ...o });
const reset = (contacts, set = {}) => { own(`truncate lookup_log, lookup_settings, contact_suggestions, dnc_results, workspaces, integration_secrets; insert into workspaces values ('${U}', ${lit(JSON.stringify({ contacts }))});
  insert into integration_secrets (user_id, app, secret_enc, status) values ('${U}','tracerfy','k','connected'); insert into lookup_settings (owner_id,is_on,monthly_cap,skip_ids,skip_words) values ('${U}',${set.on ?? true},${set.cap ?? 20},'{${(set.ids || []).join()}}','{${(set.words || []).map(w => `"${w}"`).join()}}')`); };
/* pretend Tracerfy */
function fake({ credits = 1000, answer, pend = 1, dncList = [], trace, scrubFail } = {}) {
  const st = { calls: [], credits, jobs: new Map(), n: 100 };
  st.fetch = async (url, o) => {
    const u = new URL(url), ok = b => new Response(typeof b === 'string' ? b : JSON.stringify(b)); st.calls.push(o.method + ' ' + u.pathname);
    if (u.hostname !== 'tracerfy.com') { assert(!(o.headers || {}).Authorization, 'key sent to file host'); return ok(st.files[u.pathname]); }
    assert.equal(o.headers.Authorization, 'Bearer KEY');
    if (u.pathname === '/v1/api/analytics/') return ok({ balance: st.credits });
    if (u.pathname === '/v1/api/trace/') { if (trace) return trace(); const rows = JSON.parse(o.body.get('json_data')); assert.equal(o.body.get('trace_type'), 'normal'); st.sent = rows; st.opts = [...o.body.keys()]; const id = st.n++; st.jobs.set(id, { left: pend, rows }); return ok({ queue_id: id, status: 'pending' }); }
    if (u.pathname === '/v1/api/queues/') return ok([...st.jobs].filter(([, j]) => j.rows).map(([id, j]) => j.left-- > 0 ? { id, pending: true, download_url: null } : { id, pending: false, credits_deducted: (j.res = j.rows.map(answer).filter(Boolean)).length }));
    let m = u.pathname.match(/^\/v1\/api\/queue\/(\d+)$/); if (m) { const r = st.jobs.get(+m[1]).res; st.credits -= r.length; return ok(r); }
    if (u.pathname === '/v2/api/dnc/scrub/') { if (scrubFail) return new Response('{}', { status: scrubFail }); const id = st.n++; st.jobs.set(id, { left: pend, phones: JSON.parse(o.body).phones }); return ok({ dnc_queue_id: id }); }
    m = u.pathname.match(/^\/v2\/api\/dnc\/queue\/(\d+)$/); if (m) { const j = st.jobs.get(+m[1]); if (j.left-- > 0) return ok({ id: +m[1], pending: true }); st.credits -= j.phones.length; st.files = { '/f.csv': 'phone,label,national_dnc,state_dnc,state_dnc_list,litigator,is_clean\n' + j.phones.map(p => dncList.includes(p) ? `${p},,True,False,"MI,OH",False,False` : `${p},,False,False,,False,True`).join('\n') }; return ok({ id: +m[1], pending: false, download_url: 'https://tracerfy.nyc3.cdn.digitaloceanspaces.com/f.csv', credits_deducted: j.phones.length }); }
    throw new Error('unexpected ' + u.pathname);
  };
  return st;
}
const hit = (r, i, o = {}) => ({ label: r.ref, first_name: r.first, last_name: r.last, address: r.address, primary_phone: `73455501${String(10 + i)}`, primary_phone_type: 'Mobile', ...o });
const errs = [], mk = f => L.createLookup({ db: L.lookupDb(pool('porchside_server')), open: () => ({ token: 'KEY' }), fetch: f.fetch, sleep: async () => {}, log: { error: m => errs.push(m) } });
let n = 0; const t = async (name, fn) => { errs.length = 0; await fn(); n++; console.log('ok', name); };

await t('addresses', () => {
  const s = L.splitAddress;
  assert.deepEqual(s('123 Main St, Canton, MI 48187'), { address: '123 Main St', city: 'Canton', state: 'MI', zip: '48187' });
  assert.deepEqual(s('12345 Oak Hill Dr Northville, MI 48167'), { address: '12345 Oak Hill Dr', city: 'Northville', state: 'MI', zip: '48167' });
  assert.equal(s('7 Park Ave Ct Garden City, MI').city, 'Garden City'); assert.equal(s('12 Elm St, Apt 4, Ann Arbor, Michigan').address, '12 Elm St, Apt 4');
  for (const bad of ['', 'Canton, MI', 'PO Box 9, Canton, MI', '123 Main St', '123 Main St, 48187']) assert.equal(s(bad), null, bad);
});
await t('finds, checks, leaves the right people out', async () => {
  reset([C('c1'), C('c2'), C('c3', { tier: '2nd' }), C('c4', { tier: '3rd+' }), C('c5', { phone: '(734) 555-0000' }), C('c6', { address: '' }), C('c7', { paused: { since: 'x' } }), C('c8', { tags: 'x, Referral Partner' }), C('c9', { dnc: true }), C('c10'), C('c11', { address: '88 Maple Ct, Novi, MI 48375' }), C('c12'), C('c13', { address: '' })], { ids: ['c10'], words: ['88 maple'] });
  own(`insert into contact_suggestions (owner_id,contact_id,field,value,source) values ('u1','c12','phone','7345559999','your workbook'),('u1','c13','address','9 Elm St, Canton, MI 48187','your workbook')`);
  const f = fake({ answer: (r, i) => r.last === 'Testc2' ? null : hit(r, i), dncList: ['7345550113'] }); await mk(f).run();
  assert.deepEqual(errs, []); assert.deepEqual(f.sent.map(r => r.last).sort(), ['Testc1', 'Testc13', 'Testc2', 'Testc3']);
  const s = one(`select contact_id, value, source from contact_suggestions where source like 'Tracerfy%' order by 1`); assert.deepEqual(s.map(x => x.contact_id), ['c1', 'c13', 'c3']);
  assert.equal(one(`select * from dnc_results where on_list`).length, 1); assert.equal(one(`select * from dnc_results where not on_list`).length, 2);
  assert.equal(one(`select lookup_spent('u1') n`)[0].n, 0.12); assert.equal(one(`select last_error from integration_secrets`)[0].last_error, null);
  const k = f.calls.length; await mk(f).run(); assert(!f.calls.slice(k).some(c => c.startsWith('POST')), 'second run must not send again');
});
await t('off means nothing is sent', async () => { reset([C('c1')], { on: false }); const f = fake({ answer: hit }); await mk(f).run(); assert.deepEqual(f.calls, []); });
await t('limit holds', async () => {
  reset(Array.from({ length: 30 }, (_, i) => C('c' + (i + 1))), { cap: 0.25 }); const f = fake({ answer: hit }); for (let i = 0; i < 4; i++) await mk(f).run();
  assert(one(`select lookup_spent('u1') n`)[0].n <= 0.25); assert.equal(one(`select count(*) n from contact_suggestions`)[0].n, 6); assert.match(one(`select last_error e from integration_secrets`)[0].e, /limit is used up/);
  assert.throws(() => run('porchside_server', `insert into lookup_log (owner_id,kind,ref,max_cost) values ('u1','dnc','x',0.02)`), /monthly limit/);
  assert.throws(() => run('porchside_server', `update lookup_settings set monthly_cap = 200`), /permission denied/);
  assert.throws(() => run('porchside_server', `select * from workspaces`), /permission denied/);
  assert.throws(() => run('porchside_server', `update lookup_log set max_cost = 0.001`), /permission denied/);
  assert.equal(run('porchside_server', `select count(*) from contact_suggestions where source not like 'Tracerfy%'`).trim(), '0');
});
await t('no credits: nothing sent', async () => { reset([C('c1')]); const f = fake({ credits: 1, answer: hit }); await mk(f).run(); assert(!f.calls.some(c => c.startsWith('POST'))); assert.match(one(`select last_error e from integration_secrets`)[0].e, /Out of Tracerfy credits/); });
await t('402 costs nothing and can be tried again', async () => { reset([C('c1')]); let on = true; const f = fake({ answer: hit, trace: () => on ? new Response('{}', { status: 402 }) : null }); await mk(f).run(); assert.equal(one(`select status s, cost c from lookup_log`)[0].s, 'failed'); assert.equal(one(`select lookup_spent('u1') n`)[0].n, 0);
  const g = fake({ answer: hit }); await mk(g).run(); assert.equal(one(`select count(*) n from contact_suggestions`)[0].n, 1); });
await t('unclear answer: kept at full price, never sent again', async () => { reset([C('c1')]); const f = fake({ trace: () => { throw new Error('socket hang up'); } }); await mk(f).run(); assert.equal(one(`select status s from lookup_log`)[0].s, 'held'); assert.equal(one(`select lookup_spent('u1') n`)[0].n, 0.02); const g = fake({ answer: hit }); await mk(g).run(); assert(!g.calls.some(c => c.startsWith('POST'))); });
await t('slow job is picked up next run', async () => { reset([C('c1')]); const f = fake({ answer: hit, pend: 15 }); await mk(f).run(); assert.equal(one(`select count(*) n from contact_suggestions`)[0].n, 0); await mk(f).run(); assert.equal(one(`select count(*) n from contact_suggestions`)[0].n, 1); await mk(f).run(); await mk(f).run(); assert.equal(f.calls.filter(c => c === 'POST /v1/api/trace/').length, 1); assert.equal(f.calls.filter(c => c.startsWith('POST')).length, 2); assert.equal(one(`select count(*) n from dnc_results`)[0].n, 1); });
await t('wrong person or bad number is not suggested', async () => { reset([C('c1'), C('c2'), C('c3')]); const f = fake({ answer: (r, i) => hit(r, i, r.last === 'Testc1' ? { last_name: 'Other' } : r.last === 'Testc2' ? { primary_phone: '1234' } : { primary_phone_type: 'Landline', mobile_1: '(313) 555-0177' }) }); await mk(f).run(); assert.deepEqual(one(`select value v from contact_suggestions`), [{ v: '3135550177' }]); });
await t('check refused: number still waits, tried again', async () => { reset([C('c1')]); await mk(fake({ answer: hit, scrubFail: 429 })).run(); assert.equal(one(`select count(*) n from dnc_results`)[0].n, 0); await mk(fake({ answer: hit })).run(); assert.equal(one(`select count(*) n from dnc_results`)[0].n, 1); });
await t('signed-in person sees only their own', () => {
  const as = (u, s) => run('postgres', `begin; set local role authenticated; set local t.uid='${u}'; ${s}; commit`).trim();
  assert.equal(as('u2', 'select count(*) from lookup_settings'), '0'); assert.equal(as('u1', 'select count(*) from lookup_settings'), '1');
  as('u2', `insert into lookup_settings (owner_id, is_on, monthly_cap) values ('u2', true, 5)`); assert.throws(() => as('u2', `insert into lookup_settings (owner_id, is_on) values ('u3', true)`), /row-level/);
  assert.throws(() => as('u1', `update lookup_settings set monthly_cap = 900`), /check constraint/); assert.throws(() => as('u1', `update lookup_settings set skip_ids = '{}'`), /permission denied/);
  as('u2', `update lookup_settings set monthly_cap = 9 where owner_id='u1'`); assert.equal(one(`select monthly_cap m from lookup_settings where owner_id='u1'`)[0].m, 20);
  assert.throws(() => as('u1', `select * from lookup_due('u1')`), /permission denied/); assert.throws(() => as('u1', `insert into lookup_log (owner_id,kind,ref,max_cost) values ('u1','dnc','x',0.02)`), /permission denied/);
});
console.log(n, 'passed');
