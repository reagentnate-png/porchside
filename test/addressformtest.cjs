/* Address form: the public page and how Porchside files the answers. All people are made up.
   Run: NODE_PATH=<folder with jsdom>/node_modules node test/addressformtest.cjs */
const { JSDOM } = require('jsdom'); const fs = require('fs'), path = require('path'), assert = require('assert');
const root = path.join(__dirname, '..'), sleep = ms => new Promise(r => setTimeout(r, ms));
async function page() {
  const html = fs.readFileSync(root + '/card/index.html', 'utf8').replace(/<link[^>]*>/g, ''); const sent = []; let fail = false;
  const dom = new JSDOM(html, { url: 'https://start.reagentnathaniel.com/card?src=ig-story!', runScripts: 'dangerously', beforeParse(w) { w.fetch = async (u, o) => { if (/anonymous$/.test(u)) return { ok: true, json: async () => ({ token: 't', expires_at: Date.now() / 1000 + 900 }) }; sent.push([u, o]); return { ok: !fail, status: fail ? 500 : 201 }; }; } });
  const d = dom.window.document, $ = i => d.getElementById(i), go = async () => { $('f').dispatchEvent(new dom.window.Event('submit', { cancelable: true })); await sleep(20); };
  assert.equal($('consent').checked, false); assert(d.querySelector('meta[name=robots][content=noindex]'));
  await go(); assert.match($('err').textContent, /first name/); assert.equal(sent.length, 0);
  Object.assign($('first'), { value: ' Pat ' }); $('last').value = 'Example'; $('street').value = 'Main St'; $('city').value = 'Canton'; $('zip').value = '4818';
  await go(); assert.match($('err').textContent, /house number/); $('street').value = '1 Main St'; await go(); assert.match($('err').textContent, /ZIP/); $('zip').value = '48187-1234';
  $('consent').checked = true; await go(); assert.match($('err').textContent, /phone number, or untick/); $('consent').checked = false; $('state').value = 'Michigan';
  fail = true; await go(); assert.match($('err').textContent, /didn't go through/); assert.equal($('first').value, ' Pat '); fail = false; sent.length = 0;
  await go(); const b = JSON.parse(sent[0][1].body); assert.match(sent[0][0], /\/address_intake$/); assert.equal(sent[0][1].headers.Prefer, 'return=minimal');
  assert.deepEqual(b, { first: 'Pat', last: 'Example', street: '1 Main St', unit: null, city: 'Canton', state: 'MI', zip: '48187', phone: null, email: null, source: 'ig-story', consent: false, consent_text: null });
  assert($('f').hidden && !$('done').hidden); assert.match($('done').textContent, /Got it, Pat/);
  const sql = fs.readFileSync(root + '/server/address-form/schema.sql', 'utf8'); assert(sql.includes("'" + $('consentText').textContent.trim().replace(/'/g, "''") + "'"), 'page and database wording match');
  console.log('page ok');
}
async function app() {
  const html = fs.readFileSync(root + '/app/index.html', 'utf8').replace(/<script[^>]*src=[^>]*><\/script>/g, '').replace(/\n\}\);\s*<\/script>\s*<\/body>/, () => '\n;window.T = { get S(){return S}, setMe(m){me=m}, setSb(x){sb=x}, pull: () => pullAddrForms(true), enrichDecide: (...a) => enrichDecide(...a), enrichAddAll: (...a) => enrichAddAll(...a), enrichBatch, enrichAsk, mergeContacts: (...a) => mergeContacts(...a), list: () => enrichList, allPhones, clMay, row: enrichRow };\n});</script></body>');
  const dom = new JSDOM(html, { url: 'https://porchsidecrm.com/app/#/settings', runScripts: 'dangerously', pretendToBeVisual: true, beforeParse(w) { w.matchMedia = () => ({ matches: false, addEventListener() {} }); w.scrollTo = () => {}; w.fetch = async () => { throw new Error('offline'); }; w.AbortSignal = AbortSignal; } });
  await sleep(1500); const T = dom.window.T; assert(T, 'app loaded'); const S = T.S; S.sample = false; const base = { ...S.contacts[0] };
  const mk = (id, first, last, o) => ({ ...base, id, first, last, tier: '1st', phone: '', phones: undefined, address: '', tags: '', email: '', fb: '', ig: '', loftyId: '', birthday: '', notes: '', dnc: false, lat: 1, lng: 1, ...o });
  S.contacts = [mk('a', 'Ana', 'Sample', { phone: '(734) 555-0101' }), mk('b', 'Ben', 'Sample', { email: 'ben@example.com', address: '9 Old Rd, Canton, MI 48187' }), mk('c', 'Cleo', 'Mock', { phone: '(734) 555-0199', address: '8 Gone Ct, Canton, MI 48187', mailBack: { at: '2027-01-01' } }),
    mk('d1', 'Dee', 'Twin'), mk('d2', 'Dee', 'Twin'), mk('e', 'Eve', 'Spouse', { phone: '(734) 555-0105' }), mk('g', 'Gil', 'Mock')];
  const db = { rows: [], sug: [], failSug: false, log: [] };
  const row = (id, first, last, o) => ({ id, owner_id: 'u1', first, last, street: id.length + ' New St', unit: null, city: 'Plymouth', state: 'MI', zip: '48170', phone: null, email: null, source: 'ig', consent: false, consent_text: null, created_at: '2027-01-02T12:00:00Z', imported_at: null, ...o });
  db.rows = [row('r-a', 'ana', 'sample', { phone: '7345550101', email: 'ana@example.com', unit: '4', consent: true, consent_text: 'I agree' }), row('r-bb', 'Ben', 'Sample', { email: 'BEN@example.com' }), row('r-ccc', 'Cleo', 'Mock', { phone: '734-555-0103' }), row('r-dddd', 'Dee', 'Twin'), row('r-eeeee', 'Sam', 'Other', { phone: '7345550105' }), row('r-ffffff', 'New', 'Person', { phone: '7345550106' }), row('r-ggggggg', 'Gilbert', 'Mock')];
  const chain = t => { let up = null, ids = null; const q = { eq: () => q, order: () => q, limit: () => q, gte: () => q, range: () => q, select: () => q, insert: () => q, maybeSingle: async () => ({ data: null, error: null }), in(_, v) { ids = v; return q; }, update(v) { up = v; return q; },
    upsert(v, o) { if (t === 'contact_suggestions') { assert(o.ignoreDuplicates); if (db.failSug) return Promise.resolve({ error: { message: 'no' } }); for (const s of v) { assert(s.source.startsWith('your address form')); db.sug.push({ id: 's' + db.sug.length, status: 'open', ...s }); } } return Promise.resolve({ error: null }); },
    then(f, r) { if (up && ids && t === 'address_intake') { db.log.push(ids.length); db.rows.forEach(x => { if (ids.includes(x.id)) Object.assign(x, up); }); } if (up && ids && t === 'contact_suggestions') db.sug.forEach(x => { if (ids.includes(x.id)) Object.assign(x, up); });
      return Promise.resolve({ data: t === 'address_intake' ? db.rows : t === 'contact_suggestions' ? db.sug.filter(x => x.status === 'open') : t === 'workspaces' ? [{ user_id: 'u1' }] : [], error: null }).then(f, r); } }; return q; };
  T.setSb({ from: chain, auth: { getSession: async () => ({ data: { session: null } }) } }); T.setMe({ id: 'u1' });
  const c = id => S.contacts.find(x => x.id === id), acts = id => S.acts.filter(a => a.tid === id && a.kind === 'addrform');
  db.failSug = true; await T.pull(); assert.equal(S.addrForms.length, 2, 'answers needing a suggestion wait when it can\'t be saved'); db.failSug = false; await T.pull(); await sleep(100);
  assert.equal(S.addrForms.length, 7); assert(db.rows.every(r => r.imported_at), 'marked imported');
  assert.equal(c('a').address, '3 New St Unit 4, Plymouth, MI 48170'); assert.equal(c('a').email, 'ana@example.com'); assert.equal(c('a').lat, null); assert.equal(T.allPhones(c('a')).length, 1);
  assert.match(acts('a')[0].note, /Agreed to calls and texts at .*0101.*"I agree"/); assert.equal(acts('a')[0].outcome, 'optin'); assert(!c('a').raised || c('a').raised === base.raised);
  const sug = (id, f) => T.list().find(r => r.contact_id === id && r.field === f);
  assert.equal(c('b').address, '9 Old Rd, Canton, MI 48187', 'never replaced by itself'); assert(sug('b', 'address')); assert.equal(acts('b').length, 1);
  assert(sug('c', 'address') && sug('c', 'phone')); assert.equal(acts('c').length, 0); assert.match(T.row(sug('c', 'phone')), /keeps .*Use it/s);
  assert(T.enrichAsk(sug('d1', 'address')) && T.enrichAsk(sug('d2', 'address')) && T.enrichAsk(sug('e', 'address')) && T.enrichAsk(sug('g', 'address')) && !T.enrichAsk(sug('c', 'address')));
  const np = S.contacts.find(x => x.last === 'Person'); assert(np && np.tier === '' && np.source === 'Address form' && np.address === '8 New St, Plymouth, MI 48170'); assert.equal(S.contacts.length, 8);
  /* approvals */
  await T.enrichDecide(sug('c', 'phone').id, true); assert.deepEqual([...T.allPhones(c('c'))], ['(734) 555-0199', '(734) 555-0103']);
  await T.enrichDecide(sug('c', 'address').id, true); assert.equal(c('c').address, '5 New St, Plymouth, MI 48170'); assert(!c('c').mailBack && c('c').lat === null); assert.equal(acts('c').length, 1, 'one note per answer');
  await T.enrichAddAll([sug('g', 'address').id]); assert.equal(c('g').address, '9 New St, Plymouth, MI 48170'); assert.equal(c('g').lat, null); assert.equal(acts('g').length, 1);
  await T.enrichDecide(sug('d1', 'address').id, false); assert(!dom.window.document.querySelector('#modal [data-y]')); await T.enrichDecide(sug('d2', 'address').id, true); assert.equal(c('d1').address, ''); assert.equal(c('d2').address, '6 New St, Plymouth, MI 48170');
  await T.enrichDecide(sug('e', 'address').id, false); const y = dom.window.document.querySelector('#modal [data-y]'); assert(y && /Add Sam Other as a new person/.test(dom.window.document.querySelector('#modal').textContent)); y.click();
  assert(S.contacts.some(x => x.last === 'Other' && x.phone === '(734) 555-0105')); assert.equal(S.contacts.length, 9);
  const before = JSON.stringify(S.contacts); await T.pull(); assert.equal(JSON.stringify(S.contacts), before, 'nothing twice');
  T.mergeContacts('a', np.id); assert(S.addrForms.every(x => x.cid !== np.id)); assert(S.addrForms.every(x => !x.open));
  console.log('app ok');
}
page().then(app).then(() => process.exit(0)).catch(e => { console.error(e); process.exit(1); });
