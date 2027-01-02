/* Start page forms: how Porchside files consultations and agents, and the general booking page. All people are made up.
   Run: NODE_PATH=<folder with jsdom>/node_modules node test/startpagetest.cjs */
const { JSDOM } = require('jsdom'); const fs = require('fs'), path = require('path'), assert = require('assert');
const root = path.join(__dirname, '..'), sleep = ms => new Promise(r => setTimeout(r, ms));
async function book(url, store) {
  const html = fs.readFileSync(root + '/book/index.html', 'utf8').replace(/<link[^>]*>/g, '').replace(/<script src[^>]*><\/script>/g, ''); const sent = [];
  const soon = new Date(Date.now() + 3 * 864e5); soon.setUTCHours(18, 0, 0, 0); let view = null;
  const dom = new JSDOM(html, { url, runScripts: 'outside-only' }); const w = dom.window; w.scrollTo = () => {}; w.Element.prototype.scrollIntoView = () => {};
  if (store) w.sessionStorage.setItem('nr_consult', JSON.stringify(store));
  w.fetch = async (u, o) => { if (/anonymous$/.test(u)) return { ok: true, json: async () => ({ token: 't', expires_at: Date.now() / 1000 + 900 }) }; const b = JSON.parse(o.body); sent.push([u, b]);
    const out = /booking_open/.test(u) ? { open: true, len: 45, slots: [soon.toISOString()] } : /booking_create/.test(u) ? { ok: true, token: '11111111-1111-4111-8111-111111111111', starts: soon.toISOString(), ends: new Date(+soon + 27e5).toISOString(), format: b.p_data.format, kind: b.p_data.kind } : view; return { ok: true, json: async () => out }; };
  w.eval(fs.readFileSync(root + '/book/book.js', 'utf8')); await sleep(30);
  return { w, d: w.document, sent, $: i => w.document.getElementById(i), go: async () => { w.document.getElementById('f').dispatchEvent(new w.Event('submit', { cancelable: true })); await sleep(30); } };
}
async function booking() {
  const g = await book('https://start.reagentnathaniel.com/book?for=consult', { name: 'Pat Example', phone: '7345550111', email: 'pat@example.com', topics: ['selling', 'question'], message: 'Two flats' });
  assert.equal(g.d.querySelector('h1').textContent, 'Book a consultation'); assert(!/buyer|financ|new home/i.test(g.d.querySelector('main').textContent), 'no buyer wording');
  assert.equal(g.$('motivation').value, 'Selling, A question. Two flats'); assert.equal(g.$('name').value, 'Pat Example'); assert(!g.$('area') && !g.$('note'));
  g.d.querySelector('[data-slot]').click(); g.d.querySelector('[name=has_agent][value=no]').checked = true; g.d.querySelector('[name=format][value=phone]').checked = true; await g.go();
  const b = g.sent.find(x => /booking_create/.test(x[0]))[1].p_data; assert.equal(b.kind, 'general'); assert.equal(b.area, ''); assert.match(g.d.querySelector('h1').textContent, /booked, Pat/);
  assert(!/buyer|prep packet/i.test(g.d.querySelector('main').textContent + decodeURIComponent(g.$('ics').href)), 'confirmation has no buyer wording');
  const c = await book('https://start.reagentnathaniel.com/book?src=roadmap'); assert(c.$('area') && c.$('note')); assert.match(c.$('consentText').textContent, /^Optional: I agree that Nathaniel Richards of LPT Realty may call and text me at the number above about buying a home, including with automated technology\. Consent isn't required to book or to buy\. Message/);
  assert.equal(c.d.querySelector('h1').textContent, 'Book your buyer consult'); await c.go(); assert.match(c.$('err').textContent, /pick a time/); c.d.querySelector('[data-slot]').click(); await c.go(); assert.match(c.$('err').textContent, /where you'd like to live/);
  for (const [k, v] of Object.entries({ area: 'Canton', motivation: 'More room', name: 'Bo Sample', phone: '7345550112', email: 'bo@example.com' })) c.$(k).value = v;
  for (const [k, v] of [['timeline', '0-3'], ['financing', 'cash'], ['has_agent', 'no'], ['format', 'phone']]) c.d.querySelector(`[name=${k}][value="${v}"]`).checked = true;
  await c.go(); assert.equal(c.sent.find(x => /booking_create/.test(x[0]))[1].p_data.kind, 'buyer'); assert.match(c.d.querySelector('main').textContent, /prep packet/);
  console.log('booking ok');
}
async function app() {
  const html = fs.readFileSync(root + '/app/index.html', 'utf8').replace(/<script[^>]*src=[^>]*><\/script>/g, '').replace(/\n\}\);\s*<\/script>\s*<\/body>/, () => '\n;window.T = { get S(){return S}, setMe(m){me=m}, setSb(x){sb=x}, pull: () => pullStart(true), consults: () => pullConsults(true), today: startTodaySection, list: callList, ff: startFastFive, tags: loftyTags, merge: (...a) => mergeContacts(...a), draft: consultDraft, row: consultRow, go: r => { location.hash = r; } };\n});</script></body>');
  const dom = new JSDOM(html, { url: 'https://porchsidecrm.com/app/#/settings', runScripts: 'dangerously', pretendToBeVisual: true, beforeParse(w) { w.matchMedia = () => ({ matches: false, addEventListener() {} }); w.scrollTo = () => {}; w.fetch = async () => { throw new Error('offline'); }; w.AbortSignal = AbortSignal; } });
  await sleep(1500); const T = dom.window.T; assert(T, 'app loaded'); const S = T.S; S.sample = false; const base = { ...S.contacts[0] };
  const mk = (id, first, last, o) => ({ ...base, id, first, last, tier: '1st', phone: '', phones: undefined, address: '', tags: '', email: '', fb: '', ig: '', loftyId: '', birthday: '', notes: '', dnc: false, raised: undefined, ...o });
  S.contacts = [mk('a', 'Ana', 'Sample', { phone: '(734) 555-0101' }), mk('b', 'Ben', 'Mock', { email: 'ben@example.com', tags: 'SOI' })]; S.enroll = []; S.acts = []; S.deals = [];
  const row = (id, kind, first, last, phone, topics, o) => ({ id, kind, first, last, phone, email: id + '@example.com', topics, timeline: null, license: null, area: null, message: null, source: 'instagram', campaign: null, consent: false, consent_text: null, created_at: new Date().toISOString(), imported_at: null, ...o });
  const db = { rows: [row('1-rent', 'consult', 'Rae', 'Renter', '7345550102', ['renting', 'question'], { message: 'Lease <b>question</b>' }), row('2-sell', 'consult', 'ana', 'sample', '734-555-0101', ['selling', 'investing'], { timeline: '3-6', consent: true, consent_text: 'Yes' }),
    row('3-agent', 'agent', 'Abe', 'Agent', '7345550103', ['lpt', 'community', 'team'], { license: 'yes', area: 'Canton, MI' }), row('4-agent', 'agent', 'Ben', 'Mock', '7345550104', ['community'], { license: 'working', email: 'ben@example.com' })],
    books: [{ id: 'k1', page_id: 'buyer-consult', kind: 'general', starts: new Date(Date.now() + 2 * 864e5).toISOString(), ends: new Date(Date.now() + 2 * 864e5 + 27e5).toISOString(), name: 'Gus General', email: 'gus@example.com', phone: '7345550109', area: null, timeline: null, financing: null, motivation: 'Renting', has_agent: 'no', format: 'phone', note: null, source: 'start', status: 'booked', consent: false, created_at: new Date().toISOString() }] };
  const chain = t => { let up = null, ids = null; const q = { eq: () => q, neq: () => q, order: () => q, limit: () => q, gte: () => q, range: () => q, select: () => q, insert: () => q, upsert: () => q, maybeSingle: async () => ({ data: null, error: null }), in(_, v) { ids = v; return q; }, update(v) { up = v; return q; },
    then(f, r) { if (up && ids && t === 'start_intake') db.rows.forEach(x => { if (ids.includes(x.id)) Object.assign(x, up); }); return Promise.resolve({ data: t === 'start_intake' ? db.rows : t === 'consult_bookings' ? db.books : t === 'workspaces' ? [{ user_id: 'u1' }] : [], error: null }).then(f, r); } }; return q; };
  T.setSb({ from: chain, auth: { getSession: async () => ({ data: { session: null } }) } }); T.setMe({ id: 'u1' });
  await T.pull(); const who = n => S.contacts.find(c => c.first === n);
  assert.equal(S.startForms.length, 4); assert(db.rows.every(r => r.imported_at)); assert.equal(S.contacts.length, 4, 'two matched, two new');
  const rae = who('Rae'); assert.equal(rae.source, 'General consultation'); assert(!rae.handoff && !rae.paths); assert(!T.tags(rae).some(t => /Buyer|Seller|Investor/.test(t)), 'a renter is never tagged a buyer');
  assert.deepEqual([...who('Ana').paths], ['seller', 'investor']); assert.equal(who('Ana').handoff, 'pending'); assert(!T.tags(who('Ana')).some(t => /Buyer/.test(t)));
  const abe = who('Abe'), ben = S.contacts.find(c => c.id === 'b'); assert.equal(abe.source, 'Agent interest'); assert.equal(abe.tags, 'Agent recruit, Agent: LPT, Agent: Community, Agent: Team'); assert(!abe.handoff && !abe.raised); assert.equal(ben.tags, 'SOI, Agent recruit, Agent: Community'); assert.equal(ben.tier, '1st');
  T.ff(); const plan = id => S.enroll.some(e => e.tid === id); assert(!plan(abe.id) && !plan(ben.id) && !plan(rae.id), 'no Fast Five'); abe.loftyId = '9'; T.ff(); assert(!plan(abe.id), 'not even if Lofty has them'); abe.loftyId = '';
  const calls = T.list().map(x => x.x.id); assert(calls.includes(rae.id)); assert(!calls.includes(abe.id));
  const h = T.today(); assert.match(h, /Wants a consultation/); assert.match(h, /Agents who want in/); assert(h.includes('&lt;b&gt;question') && !h.includes('<b>question')); assert.match(h, /so call them/);
  const before = JSON.stringify(S.contacts); await T.pull(); assert.equal(JSON.stringify(S.contacts), before, 'nothing twice');
  await T.consults(); const gus = who('Gus'); assert(gus && gus.source === 'General consultation' && !gus.handoff); assert.equal(S.deals.length, 0, 'no buyer deal'); const x = S.consults[0]; assert(!/prep|buyer/i.test(T.draft(x))); assert.match(T.row(x), /General consultation/); assert(!/null|undefined/.test(T.row(x) + gus.notes));
  for (const r of ['#/today', '#/contacts', '#/consults']) { T.go(r); await sleep(80); assert(dom.window.document.querySelector('#main').textContent.length > 200, r); }
  T.merge('a', rae.id); assert(S.startForms.every(f => f.cid !== rae.id));
  console.log('app ok');
}
booking().then(app).then(() => process.exit(0)).catch(e => { console.error(e); process.exit(1); });
