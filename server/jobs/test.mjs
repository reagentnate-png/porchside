import assert from 'node:assert/strict';
import { porchsideLines, calendarLines, signatureLines, offerLines, tracker, expireds, fromSignature, amountIn, receiptRow, classify, statement, receipts, nice, fromNice, day } from './jobs.mjs';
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
const PRIV = ['pizza.example', 'lender.example', 'pizzaplace'];
assert.equal(receiptRow(r('orders@pizza.example', 'Receipt', 'Total: $9.00'), undefined, PRIV), null, 'personal spending is never logged');
assert.equal(receiptRow(r('info@gmaronline.com', 'Receipt#:1', 'see attached'))[7], "I couldn't read the amount. What was it?");
/* A fake workbook: each tab is its own list of rows */
function book({ done = [], waiting = [], rules = [], income = [], lines = [], mail = [] } = {}) {
  const writes = {};
  return { writes,
    get: async (_, range) => range.startsWith('Receipts') ? done : range.startsWith("'To review'") ? waiting : range.startsWith("'Vendor") ? rules : range.startsWith('Statement') ? lines : income,
    search: async () => mail,
    set: async (_, range, values) => { writes[range.split('!')[0].replace(/'/g, '')] = { range, values }; } };
}
const msg = (id, from, subject, text, extra = {}) => ({ from, subject, text, at: at('2027-01-05T15:00:00Z'), threadId: id, id, labels: [], ...extra });
const run = (b, live = true) => receipts({ g: b, sheet: 's', now: new Date(), live, log: quiet, priv: ['pizza.example', 'lender.example', 'pizzaplace'] });

assert.equal((await run(book({ done: [['Jan 5, 2027', 'GMAR', '', '$99.00', '', '', 'x']], mail: [msg('2', 'info@gmaronline.com', 'Receipt#:2', 'Total paid: $99.00')] }))).length, 0, 'already logged');
assert.equal((await run(book({ done: [['Dec 31, 2026', 'GMAR', '', '$99.00', '', '', 'https://mail.google.com/mail/?authuser=a#all/thread-f:1886141975482320800']], mail: [msg('1a2cec222c93c7a0', 'info@gmaronline.com', 'Receipt#:3', 'see attached')] }))).length, 0, 'a receipt already linked in the sheet is not added again');

/* a new vendor waits for an answer; private spending and advertising are never written */
let b = book({ mail: [msg('10', 'billing@newtool.io', 'Your receipt from New Tool', 'Amount paid $12.00'), msg('11', 'orders@pizza.example', 'Your order receipt', 'Total: $9.00'),
  msg('12', 'billing@lender.example', 'You paid $16.07 on your plan', ''), msg('13', 'deals@shop.example', 'Big sale, order total: $5.00', '', { labels: ['CATEGORY_PROMOTIONS'] }),
  msg('14', 'da@lpt.com', 'Invoice For 1 Test Road, Town, MI, 48000 - Closing on January 20, 2027', 'see attached')] });
assert.equal((await run(b)).length, 0);
assert.equal(b.writes['To review'].values.length, 1);
assert.deepEqual([b.writes['To review'].values[0][1], b.writes['To review'].values[0][3], b.writes['To review'].values[0][8]], ['billing@newtool.io', 12, 'newtool.io']);
assert.equal(b.writes.Income.values[0][1], '1 Test Road, Town, MI, 48000', 'a commission statement is income, not an expense');

/* his answer moves the row to Receipts and is remembered for the next one */
const waitingRow = ['Jan 5, 2027', 'New Tool', 'Your receipt', '$12.00', 'https://x#all/thread-f:16|msg-f:16', 'Porchside CRM', '', 'New vendor. Your answer is remembered.', 'newtool.io'];
b = book({ waiting: [waitingRow], mail: [msg('20', 'billing@newtool.io', 'Your receipt from New Tool', 'Amount paid $13.00')] });
const moved = await run(b);
assert.deepEqual(moved.map(x => [x[3], x[5]]), [[12, 'Porchside CRM'], [13, 'Porchside CRM']]);
assert.deepEqual(b.writes['Vendor rules'].values[0].slice(0, 3), ['newtool.io', 'New Tool', 'Porchside CRM']);
assert.deepEqual(b.writes['To review'].values, [Array(9).fill('')], 'the answered row is cleared');
b = book({ rules: [['newtool.io', 'New Tool', 'Personal', '']], mail: [msg('21', 'billing@newtool.io', 'Your receipt', 'Amount paid $13.00')] });
await run(b); assert.equal(b.writes['To review'], undefined, 'a vendor marked personal is never asked about again');

/* a marketplace is asked every time, and a Personal answer skips only that order */
const shop = ['Jan 5, 2027', 'Amazon.com', 'Ordered', '$20.00', 'https://x#all/thread-f:48|msg-f:48', 'Personal', '', 'Asked each time: this seller is used for both.', 'amazon.com'];
b = book({ waiting: [shop], mail: [msg('31', 'auto-confirm@amazon.com', 'Your invoice', 'Order total: $44.00')] });
await run(b);
assert.equal(b.writes['Vendor rules'].values[0][0], 'msg:48');
assert.equal(b.writes['To review'].values[0][3], 44);
assert.equal(classify(msg('40', 'Tracerfy <receipts+acct_1@stripe.com>', 'Your Tracerfy receipt', 'You paid $20.00')).row[5], 'Real estate (LPT)');
assert.equal(classify(msg('41', 'team@info.hostinger.com', 'Payment successful', 'KVM 2 for 2 years Total: $189.86')).row[5], 'Porchside CRM');
assert.equal(classify(msg('42', 'noreply@anthropic.com', 'Your receipt', 'Amount paid $20.00')), null);
/* statement lines: signs flipped, receipts matched, private skipped, one question per merchant */
const lines = [['1/5/2027', 'HOSTINGER INTL', '-40.59'], ['1/6/2027', 'TRACERFY', '-20.00'], ['1/7/2027', 'PIZZA PLACE 123', '-9.00'], ['1/8/2027', 'SQ *SIGN SHOP 88', '-50.00'], ['1/9/2027', 'SIGN SHOP 91', '-25.00'], ['1/9/2027', 'PAYMENT THANK YOU', '300.00']];
b = book({ done: [['Jan 5, 2027', 'Hostinger', '', '$40.59', '', '', 'https://x']], lines });
let got = await run(b);
assert.deepEqual(b.writes.Statement.values.map(r => r[3]), ['Already on Receipts', 'Booked', 'Personal', 'Waiting', 'Waiting', 'Not a purchase']);
assert.deepEqual(got.map(r => [r[1], r[3]]), [['Tracerfy', 20]]);
assert.deepEqual(b.writes['To review'].values.map(r => [r[1], r[3], r[8]]), [['Sign Shop', 75, 'stmt:sign shop']]);
const answered = [...b.writes['To review'].values[0]]; answered[5] = 'Real estate (LPT)'; answered[6] = 'Advertising';
b = book({ waiting: [answered], lines: lines.slice(3, 5).map(l => [...l, 'Waiting']) });
got = await run(b);
assert.deepEqual(got.map(r => [r[3], r[4], r[5]]), [[50, 'Advertising', 'Real estate (LPT)'], [25, 'Advertising', 'Real estate (LPT)']]);
/* a rate limit is waited out, a real refusal is not */
{ const { google } = await import('./google.mjs'), { writeFileSync } = await import('node:fs'), { tmpdir } = await import('node:os');
  const tokenFile = tmpdir() + '/porchside-test-token.json'; writeFileSync(tokenFile, '{"refresh_token":"x"}');
  const answers = [new Response('{"access_token":"a","expires_in":3600}'), new Response('rateLimitExceeded', { status: 403 }), new Response('{"values":[["ok"]]}'), new Response('no permission', { status: 403 })];
  const waits = [], g = google({ clientId: 'i', clientSecret: 's', tokenFile, fetch: async () => answers.shift(), wait: async ms => waits.push(ms) });
  assert.deepEqual(await g.get('s', 'A1'), [['ok']]); assert.equal(waits.length, 1);
  await assert.rejects(g.get('s', 'A1'), /403/); assert.equal(waits.length, 1); }
assert.equal(statement([['1/5/2027', 'ANTHROPIC CLAUDE', '100.00']], { rules: new Map(), receipts: [] }).status[0], 'Waiting', 'a Claude charge on a statement is asked about, not dropped');
/* Gridwise reports: made-up PDF pages in the same shape */
{ const { deflateSync } = await import('node:zlib'), { pdfText, mileage, expenses } = await import('./gridwise.mjs'), { gridwise, mileageRows } = await import('./jobs.mjs');
  const pdf = s => Buffer.concat([Buffer.from('%PDF-1.5\nstream\n'), deflateSync(Buffer.from(`BT [(${s.replace(/[()]/g, '\\$&').replace('¢', '\\242')})] TJ ET`, 'latin1')), Buffer.from('\nendstream\n')]);
  const miles = pdf('$1.00 Tax Deduction 150.0 Miles Date Hours Miles Rate Deduction March 30, 2026 3.5 100.0 72.5¢ $72.5 July 2, 2026 46.2 50.0 76.0¢ $38.0');
  assert.deepEqual(mileage(pdfText(miles)).rows.map(r => [r.date, r.miles, r.rate]), [['2026-03-30', 100, 72.5], ['2026-07-02', 50, 76]]);
  const spent = pdf('Date Category & Notes Expenses March 25, 2026 Uncategorized $99.00 Disclaimer: none');
  assert.deepEqual(expenses(pdfText(spent)), [{ date: '2026-03-25', note: 'Uncategorized', amount: 99 }]);
  const report = from => msg('50', from, 'Fwd: Gridwise Earnings Report', '', { files: [{ name: 'Gridwise Mileages Report.pdf', id: 'm' }, { name: 'Gridwise Expenses Report.pdf', id: 'e' }] });
  const g = { search: async () => [report('Me <me@example.com>')], attachment: async (_, id) => id === 'm' ? miles : spent };
  assert.equal((await gridwise({ g, from: ['me@example.com'], log: quiet })).days.size, 2);
  assert.equal((await gridwise({ g, from: [], log: quiet })).days.size, 0, 'a report from a stranger is ignored');
  const short = { ...g, attachment: async () => pdf('999.0 Miles March 30, 2026 3.5 100.0 72.5¢ $72.5') };
  assert.equal((await gridwise({ g: short, from: ['me@example.com'], log: quiet })).days.size, 0, 'a report that does not add up is left out');
  const table = mileageRows([['Jul 2, 2026', 10, 1, 76, '', 20, 'showings']], (await gridwise({ g, from: ['me@example.com'], log: quiet })).days);
  assert.deepEqual(table[1].slice(0, 7), ['2026-07-02', 50, 46.2, 76, 'Tracking ran 46 hours, so this likely includes personal or commute miles. Enter business miles.', 20, 'showings'], 'what he typed stays');
  assert.equal(table[1][8], '=ROUND(H3*D3/100,2)');
  const b = book({}); b.search = async q => q.includes('Gridwise') ? [report('no-reply@gridwise.io')] : []; b.attachment = g.attachment;
  await run(b); assert.deepEqual(b.writes['To review'].values[0].slice(1, 4), ['Gridwise expense', 'Uncategorized', 99]); assert.equal(b.writes.Mileage.values.length, 2); }
console.log('all job tests passed');
