/* Two tabs with the same account open. An older tab must not save over what the other tab added.
   Run: node test/tabstest.mjs [built app html]   (needs jsdom: NODE_PATH or a node_modules folder above) */
import { createRequire } from 'node:module'; import { readFileSync } from 'node:fs'; import { fileURLToPath } from 'node:url'; import path from 'node:path';
const { JSDOM, VirtualConsole } = createRequire((process.env.JSDOM_DIR || process.cwd()) + '/x.js')('jsdom');
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..'); const html = readFileSync(process.argv[2] || root + '/app/index.html', 'utf8');
let bad = 0; const ok = (n, c, x) => { console.log((c ? 'ok   ' : 'FAIL ') + n + (c || x === undefined ? '' : ' ' + JSON.stringify(x).slice(0, 300))); if (!c) bad++; };
const wait = ms => new Promise(r => setTimeout(r, ms)), copy = x => x == null ? x : JSON.parse(JSON.stringify(x)), errs = [];
/* One pretend server shared by every tab. update() only changes a row while every filter still matches, like the real one. */
const user = { id: 'n', email: 'n@example.com', user_metadata: { name: 'N' } };
const db = { profiles: [{ id: 'n', email: user.email, name: 'N', plan: 'monthly' }], workspaces: [{ user_id: 'n', updated_at: '2027-01-01T00:00:00.000Z', data: { v: 1, sample: false, settings: { agent: 'N' }, contacts: [{ id: 'a', first: 'Ann', last: 'Lee', tier: '1st', phone: '', notes: '' }, { id: 'b', first: 'Bo', last: 'Ray', tier: '2nd' }, { id: 'c', first: 'Cy', last: 'Fox', tier: '3rd+' }, { id: 'd', first: 'Di', last: 'Orr', tier: '3rd+' }], expireds: [], deals: [], plans: [], enroll: [], acts: [{ id: 'x1', at: '2027-01-01', type: 'contact', tid: 'a', kind: 'note', note: 'old' }], events: [], loftySeen: ['s1'], growth: { lenders: [], costs: [] } } }], seller_intake: [] };
let writes = 0, down = false;
function from(table) {
  let f = [], upd = null, ups = null; const q = { eq(k, v) { f.push(r => r[k] === v); return q; }, is(k, v) { f.push(r => (r[k] ?? null) === v); return q; }, in(k, v) { f.push(r => v.includes(r[k])); return q; },
    update(r) { upd = copy(r); return q; }, upsert(r) { ups = copy(r); return q; }, async run() { await wait(15); if (down) return { data: null, error: { message: 'offline' } }; const t = db[table] = db[table] || [];
      if (ups) { writes++; const i = t.findIndex(r => r.user_id === ups.user_id); if (i < 0) t.push(ups); else t[i] = ups; return { data: null, error: null }; }
      const hit = t.filter(r => f.every(x => x(r))); if (upd) { if (table === 'workspaces' && hit.length) writes++; hit.forEach(r => Object.assign(r, upd)); } return { data: copy(hit), error: null }; },
    async maybeSingle() { const r = await q.run(); return { data: r.data ? r.data[0] || null : null, error: r.error }; }, then(a, b) { return q.run().then(a, b); } };
  for (const k of ['select', 'order', 'limit', 'neq', 'gte', 'lte', 'not', 'or', 'range']) q[k] = () => q; return q;
}
const neon = { SupabaseAuthAdapter: () => ({}), createClient: () => ({ from, rpc: async () => ({ data: null, error: { message: 'no' } }), auth: { onAuthStateChange() {}, async getSession() { return { data: { session: { user } } }; }, async signOut() { return {}; } } }) };
async function tab(hash) {
  const vc = new VirtualConsole(); vc.on('jsdomError', e => { if (!/Not implemented|Could not load/.test(e.message)) errs.push(e.message + ' ' + ((e.detail && e.detail.stack) || '').slice(0, 300)); }); vc.on('error', (...a) => errs.push(a.map(x => (x && x.stack) || String(x)).join(' ').slice(0, 300)));
  const d = new JSDOM(html, { url: 'https://porchsidecrm.com/app/' + hash, runScripts: 'dangerously', pretendToBeVisual: true, virtualConsole: vc, beforeParse(w) { w.__neonjs = neon; w.scrollTo = () => {}; w.matchMedia = w.matchMedia || (() => ({ matches: false, addEventListener() {}, addListener() {} })); w.fetch = async () => { throw new Error('offline'); }; } });
  await wait(700); const w = d.window; return { w, S: () => w.porchside.state, save: () => w.porchside.save(), $: s => w.document.querySelector(s), main: () => w.document.querySelector('#main').textContent, person: id => w.porchside.state.contacts.find(c => c.id === id), focus: () => w.dispatchEvent(new w.Event('focus')) };
}
const saved = () => db.workspaces[0].data;
const A = await tab('#/growth'), B = await tab('#/growth');
ok('both tabs opened the account', A.S().contacts.length === 4 && B.S().contacts.length === 4 && /Lender partners/.test(A.main()));
/* 1. What happened on Jan 1: a lender added in one tab, then an older tab saved something else */
const f = B.$('#lform'); f.elements.name.value = 'Test Lender'; f.elements.company.value = 'Bank'; f.dispatchEvent(new B.w.Event('submit', { cancelable: true, bubbles: true })); await wait(3000);
ok('lender saved from tab B', saved().growth.lenders.length === 1);
A.person('a').notes = 'from A'; A.S().contacts.push({ id: 'n1', first: 'New', last: 'InA', tier: '3rd+' }); A.S().acts.unshift({ id: 'xa', at: '2027-01-02', type: 'contact', tid: 'a', kind: 'call', note: 'A call' }); A.save(); await wait(3200);
ok('the older tab keeps the lender', saved().growth.lenders.length === 1, saved().growth);
ok("the older tab's own changes are saved", saved().contacts.find(c => c.id === 'a').notes === 'from A' && saved().contacts.some(c => c.id === 'n1') && saved().acts[0].id === 'xa');
ok('the older tab now shows the lender', /Test Lender/.test(A.main()));
/* 2. Both tabs change things at the same time */
B.person('a').phone = '313-555-0100'; B.S().contacts = B.S().contacts.filter(c => c.id !== 'd'); B.S().loftySeen.push('s2'); B.S().acts.unshift({ id: 'xb', at: '2027-01-02', type: 'contact', tid: 'b', kind: 'text', note: 'B text' }, { id: 'lb', lcid: 'L9', at: '2027-01-02', type: 'contact', tid: 'b', kind: 'email', note: 'lofty' }); B.save();
const ref = A.person('a'); ref.email = 'ann@example.com'; A.S().loftySeen.push('s3'); A.S().acts.unshift({ id: 'la', lcid: 'L9', at: '2027-01-02', type: 'contact', tid: 'b', kind: 'email', note: 'lofty' }); A.save(); await wait(5500);
let d = saved(), ann = d.contacts.find(c => c.id === 'a');
ok('both fields on one person kept', ann.phone === '313-555-0100' && ann.email === 'ann@example.com' && ann.notes === 'from A', ann);
ok('a delete stays deleted, others stay', d.contacts.map(c => c.id).sort().join() === 'a,b,c,n1', d.contacts.map(c => c.id)); ok('plain lists joined', ['s1', 's2', 's3'].every(x => d.loftySeen.includes(x)), d.loftySeen);
ok('the same Lofty item is kept once', d.acts.filter(a => a.lcid === 'L9').length === 1, d.acts); ok('history from both tabs', ['xa', 'xb', 'x1'].every(i => d.acts.filter(a => a.id === i).length === 1), d.acts.map(a => a.id)); ok('open cards still point at the live record', ref === A.person('a'));
/* 3. An idle tab catches up when you come back to it, and saves nothing itself */
A.focus(); B.focus(); await wait(2500); A.person('b').tier = '1st'; A.save(); await wait(3200); const n = writes; B.focus(); await wait(400);
ok('an idle tab catches up when you return', B.person('b').tier === '1st' && B.person('a').email === 'ann@example.com'); ok('catching up saves nothing', writes === n, writes - n);
/* 4. Clashes */
B.person('b').notes = 'B note'; B.S().contacts = B.S().contacts.filter(c => c.id !== 'c'); B.save(); A.person('b').notes = 'A note'; A.person('c').notes = 'edited'; await wait(3000); A.save(); await wait(3200);
ok('same field: the latest save wins', saved().contacts.find(c => c.id === 'b').notes === 'A note'); ok('an edited person is not lost to a delete', saved().contacts.some(c => c.id === 'c' && c.notes === 'edited'));
/* 5. Typing is never interrupted */
const inp = A.$('#lform').elements.name; inp.focus(); inp.value = 'Half typ'; B.focus(); await wait(2300); B.S().growth.lenders.push({ id: 'l2', name: 'Second', company: '' }); B.save(); await wait(3000); A.focus(); await wait(400);
ok('typing is kept while changes arrive', A.$('#lform').elements.name.value === 'Half typ' && A.S().growth.lenders.length === 2); inp.blur(); await wait(600); ok('the screen redraws once you stop', /Second/.test(A.main()));
/* 6. Offline, then back; and signing out saves first */
down = true; A.person('a').notes = 'offline edit'; A.save(); await wait(2800); down = false; B.person('a').tags = 'x'; B.save(); await wait(3000); A.save(); await wait(3200);
ok('a save made offline goes through later and merges', saved().contacts.find(c => c.id === 'a').notes === 'offline edit' && saved().contacts.find(c => c.id === 'a').tags === 'x');
B.person('a').tier = '2nd'; B.save(); B.$('[data-act=sign-out]').click(); await wait(1500); ok('signing out saves first', saved().contacts.find(c => c.id === 'a').tier === '2nd');
/* 7. Every screen still opens */
for (const r of ['today', 'soi', 'expireds', 'pipeline', 'plans', 'social', 'growth', 'pocket', 'consults', 'team', 'goals', 'events', 'settings']) { A.w.location.hash = '#/' + r; await wait(60); if (/Something went wrong/.test(A.main())) ok('screen ' + r, false, A.main().slice(0, 200)); }
ok('no page errors', !errs.length, errs); console.log(bad ? bad + ' failed' : 'all passed'); process.exit(bad ? 1 : 0);
