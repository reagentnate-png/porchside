import assert from 'node:assert/strict';
import { porchsideLines, calendarLines, signatureLines, offerLines, tracker, expireds, fromSignature, amountIn, receiptRow, receipts, nice, fromNice, day } from './jobs.mjs';
const T = '2027-01-08', F = '2027-01-01', at = s => new Date(s);
assert.equal(nice('2027-01-05'), 'Jan 5, 2027'); assert.equal(fromNice('Jan 5, 2027'), '2027-01-05');
assert.equal(day(at('2027-01-01T01:00:00Z')), '2026-12-31', 'a 1 AM UTC signature belongs to the evening before');

const rows = [
  { what: 'conv', d: '2027-01-04', n: 2, who: 'A One, B Two', key: 'conv-2027-01-04' },
  { what: 'appt', d: '2027-01-04', n: 1, who: 'Sam Seller', key: 'appt-1', stage: 'expired' },
  { what: 'appt', d: '2027-01-04', n: 1, who: 'Bea Buyer', key: 'appt-2' },
  { what: 'deal', d: '2027-01-03', who: 'Bea Buyer', key: 'd1', typ: 'buyer', stage: 'Consult' },
  { what: 'deal', d: '2026-01-01', who: '1 Old St', key: 'd2', typ: 'listing', stage: 'Active' }];
const p = porchsideLines(rows, F, T);
assert.deepEqual(p.map(l => l[1]), ['Conversations', 'Listing appointments set', 'Buyer appointments set', 'Buyer appointments set']);

const ev = (id, summary, created, end) => ({ id, summary, status: 'confirmed', created, end: { dateTime: end } });
const c = calendarLines([ev('e1', 'Listing appointment: Jo Smith', '2027-01-02T15:00:00Z', '2027-01-03T15:00:00Z'), ev('e2', 'Appointment with a showing agent', '2027-01-02T15:00:00Z', '2027-01-03T15:00:00Z'), ev('e3', 'Prep: listing appointment', '2027-01-02T15:00:00Z', '2027-01-03T15:00:00Z')], F, T, []);
assert.deepEqual(c.map(l => l[5]), ['set-e1', 'held-e1']);

const m = (subject, when = '2027-01-05T15:00:00Z') => ({ subject, at: at(when) });
const s = signatureLines([
  m('Jo Smith has signed Exclusive Listing Contract (Designated Agency) in 12 Oak St'),
  m('Jo Smith has signed Addendum to Exclusive Listing Contract in 12 Oak St'),
  m('Pat Lee, Member has signed Exclusive Buyer Agency Contract in Pat Lee'),
  m('Pat Lee has signed Purchase Agreement in 9 Elm Rd'),
  m('Ann Roe has signed Purchase Agreement in 12 Oak St'),
  m('You have signed Form W9 2024 in Sam Agent 101')], F, T);
assert.deepEqual(s.map(l => l[5]), ['signed-12-oak', 'buyer-lee', 'offer-9-elm']);
assert.deepEqual(offerLines([m('Offer to Purchase (44 Pine Ave, Detroit)'), m('Re: something else')], F, T).map(l => l[5]), ['offer-44-pine']);

/* the tracker writes nothing in shadow mode, and never writes a key twice when live */
const fake = () => { const writes = []; let filled = false; return { writes,
  async get(_, r) { if (r.includes('log')) return [['Jan 4, 2027', 'Conversations', '1', 'x', 'Porchside', 'conv-2027-01-04']]; if (r.endsWith('BF1')) return [['15']]; if (r.endsWith('BF2')) return [['0']]; if (filled) return [['none']]; filled = true; return [['C12', '2', 'AB12']]; },
  async set(_, r, v) { writes.push([r, v]); }, async events() { return []; }, async search() { return []; } }; };
const db = { query: async () => ({ rows: [rows[0], { what: 'lofty', d: '2027-01-04', who: '=HYPERLINK("x")', key: 'lofty-1' }] }) };
const quiet = () => {};
let g = fake(); await tracker({ g, db, owner: 'o', sheet: 's', now: at('2027-01-08T12:00:00Z'), live: false, log: quiet }); assert.equal(g.writes.length, 0);
g = fake(); await tracker({ g, db, owner: 'o', sheet: 's', now: at('2027-01-08T12:00:00Z'), live: true, log: quiet });
assert.equal(g.writes[0][0], "'Autofill log'!A15:G15"); assert.equal(g.writes[1][0], "'Autofill log'!C5:D5"); assert.deepEqual(g.writes.slice(2).map(w => w[0]), ["'Daily Log'!C12", "'Autofill math'!AB12"]);

let added = 0; const eg = had => ({ search: async () => [{ id: 'm1', at: at('2027-01-08T01:00:00Z') }], events: async () => had, addEvent: async () => added++ });
await expireds({ g: eg([]), now: at('2027-01-08T13:33:00Z'), live: true, log: quiet }); await expireds({ g: eg([{}]), now: at('2027-01-08T13:33:00Z'), live: true, log: quiet }); await expireds({ g: eg([]), now: at('2027-01-08T13:33:00Z'), live: false, log: quiet });
assert.equal(added, 1);

assert.deepEqual(fromSignature('Hi there\n\nThanks!\nJane Doe\n313-555-0123\n12 Oak Street, Detroit, MI 48207', 'Jane Doe'), { phone: '3135550123', address: '12 Oak Street, Detroit, MI 48207' });
assert.deepEqual(fromSignature('Jane Doe\nAcme Realty\n313-555-0123', 'Jane Doe'), {}, 'an office signature is skipped');
assert.deepEqual(fromSignature('ok\nJane\n\nOn Tue, Sam wrote:\n> 734-555-0000', 'Jane Doe'), {}, 'quoted text is never read');

assert.equal(amountIn('You paid $20.00 on January 1'), 20); assert.equal(amountIn('Thank you for your $59.16 USD payment to GMAR'), 59.16); assert.equal(amountIn('no money here'), null);
const r = (from, subject, text) => ({ from, subject, text, at: at('2027-01-05T15:00:00Z'), threadId: 't1', id: 'm1' });
assert.equal(receiptRow(r('onlineordering@littlecaesars.com', 'Receipt', 'Total: $9.00')), null, 'personal spending is never logged');
assert.equal(receiptRow(r('info@gmaronline.com', 'Receipt#:1', 'see attached'))[7], "I couldn't read the amount. What was it?");
const rg = { writes: [], get: async () => [['Jan 5, 2027', 'GMAR', '', '$99.00', '', '', 'x']], search: async () => [r('info@gmaronline.com', 'Receipt#:2', 'Total paid: $99.00')], set: async function (_, range, v) { this.writes.push(v); } };
assert.equal((await receipts({ g: rg, sheet: 's', now: new Date(), live: true, log: quiet })).length, 0, 'already logged');
const seen = { get: async () => [['Dec 31, 2026', 'GMAR', '', '$99.00', '', '', 'https://mail.google.com/mail/?authuser=a#all/thread-f:1886141975482320800|msg-f:1']], search: async () => [{ ...r('info@gmaronline.com', 'Receipt#:3', 'see attached'), threadId: '1a2cec222c93c7a0' }], set: async () => {} };
assert.equal((await receipts({ g: seen, sheet: 's', now: new Date(), live: false, log: quiet })).length, 0, 'a receipt already linked in the sheet is not added again');
console.log('all job tests passed');
