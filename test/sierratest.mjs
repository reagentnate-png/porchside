/* Sierra connector: key check, paging, agent filter and the shape Porchside stores. Run: node test/sierratest.mjs */
import assert from 'node:assert/strict';
import { sierra } from '../server/integrations/apps.mjs';
const calls = [];
const lead = i => ({ id: 1000 + i, firstName: 'Pat' + i, lastName: 'Lee', email: i % 2 ? `p${i}@x.com` : 'bad', phone: '734-555-' + String(1000 + i).slice(-4), leadStatus: i % 3 ? 'Active' : 'Prime', source: 'Zillow', assignedTo: { agentUserFirstName: 'Ann', agentUserLastName: 'Cole', agentUserEmail: 'Ann@Team.com' }, tags: [{ name: 'Buyer' }, 'Hot'], streetAddress: '1 Elm', city: 'Canton', state: 'MI', zip: '48187', creationDate: '2026-12-01T10:00:00Z', updateDate: '2026-12-30T10:00:00Z' });
const TOTAL = 230;
globalThis.fetch = async (url, opts) => {
  calls.push({ url: String(url), headers: opts.headers });
  if (opts.headers['Sierra-ApiKey'] !== 'good') return new Response(JSON.stringify({ success: false, message: 'Invalid key' }), { status: 401 });
  const u = new URL(url); assert.equal(u.origin + u.pathname, 'https://api.sierrainteractivedev.com/leads/find');
  const size = +u.searchParams.get('pageSize'), page = +(u.searchParams.get('pageNumber') || 1);
  const all = Array.from({ length: TOTAL }, (_, i) => lead(i)); const slice = all.slice((page - 1) * size, page * size);
  return new Response(JSON.stringify({ success: true, data: { totalRecords: TOTAL, pageSize: size, totalPages: Math.ceil(TOTAL / size), leads: slice } }), { status: 200 });
};
await assert.rejects(sierra.check({ apiKey: '' }), e => e.status === 400);
await assert.rejects(sierra.check({ apiKey: 'nope' }), e => e.status === 401);
await assert.rejects(sierra.check({ apiKey: 'good', agentEmail: 'not an email' }), e => e.status === 400);
const ok = await sierra.check({ apiKey: 'good', agentEmail: ' Ann@Team.com ' });
assert.deepEqual(ok.meta, { total: TOTAL, agentEmail: 'ann@team.com' });
assert.equal(new URL(calls.at(-1).url).searchParams.get('agentEmail'), 'ann@team.com');
assert.equal(calls.at(-1).headers['Sierra-OriginatingSystemName'], 'Porchside');
calls.length = 0;
const { sierra: si } = await sierra.pull({ apiKey: 'good' });
assert.equal(calls.length, 3); assert.equal(si.leads.length, TOTAL); assert.equal(si.total, TOTAL); assert.equal(si.capped, false);
assert(calls.every(c => !new URL(c.url).searchParams.has('agentEmail')));
assert.equal(new URL(calls[0].url).searchParams.get('includeTags'), 'true');
const L = si.leads[1];
assert.deepEqual(L, { id: '1001', first: 'Pat1', last: 'Lee', email: 'p1@x.com', phone: '734-555-1001', status: 'Active', source: 'Zillow', agent: 'Ann Cole', agentEmail: 'ann@team.com', tags: ['Buyer', 'Hot'], address: '1 Elm, Canton, MI, 48187', created: '2026-12-01T10:00:00Z', updated: '2026-12-30T10:00:00Z' });
assert.equal(si.leads[0].email, ''); /* not an email: dropped */
assert.doesNotMatch(JSON.stringify(si), /good/); /* the key is never stored with the leads */
console.log('sierra connector: all checks passed');
