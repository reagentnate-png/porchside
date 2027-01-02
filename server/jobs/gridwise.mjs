/* Reads the mileage and expense reports the Gridwise app emails as PDF files. The files are simple
   (Flate streams, one-byte text), so no PDF library is needed. */
import { inflateSync } from 'node:zlib';

const ESC = { n: '\n', r: '\r', t: '\t' };
const unescape = s => s.replace(/\\\r?\n/g, '').replace(/\\([0-7]{1,3}|[\s\S])/g, (_, e) => /^[0-7]/.test(e) ? String.fromCharCode(parseInt(e, 8)) : ESC[e] ?? e);

export function pdfText(buf) {
  const out = [];
  for (const s of Buffer.from(buf).toString('latin1').matchAll(/stream\r?\n([\s\S]*?)\r?\nendstream/g)) {
    let t; try { t = inflateSync(Buffer.from(s[1], 'latin1')).toString('latin1'); } catch { continue; }
    for (const op of t.matchAll(/\[((?:\((?:\\[\s\S]|[^\\)])*\)|[^\]()])*)\]\s*TJ|\(((?:\\[\s\S]|[^\\)])*)\)\s*Tj|\b(?:Td|TD|Tm|T\*|ET)\b/g)) {
      if (op[1] !== undefined) for (const p of op[1].matchAll(/\(((?:\\[\s\S]|[^\\)])*)\)|(-?[\d.]+)/g)) out.push(p[1] !== undefined ? unescape(p[1]) : Number(p[2]) < -150 ? ' ' : '');
      else out.push(op[2] !== undefined ? unescape(op[2]) : ' ');
    }
    out.push(' ');
  }
  return out.join('').replace(/\s+/g, ' ').trim();
}

const MONTHS = 'January February March April May June July August September October November December'.split(' ');
const DATE = `(${MONTHS.join('|')}) (\\d{1,2}), (\\d{4})`;
const iso = (m, d, y) => `${y}-${String(MONTHS.indexOf(m) + 1).padStart(2, '0')}-${d.padStart(2, '0')}`;
const n = s => Number(String(s).replace(/,/g, ''));

/* One row per tracked shift: date it started, hours it ran, miles, cents per mile. `total` is the report's own sum. */
export function mileage(text) {
  const rows = [...text.matchAll(new RegExp(`${DATE} ([\\d,]+\\.\\d) ([\\d,]+\\.\\d) (\\d+\\.\\d)¢ \\$[\\d,]+\\.\\d+`, 'g'))]
    .map(m => ({ date: iso(m[1], m[2], m[3]), hours: n(m[4]), miles: n(m[5]), rate: n(m[6]) }));
  const total = (text.match(/([\d,]+\.\d) Miles\b/) || text.match(/Miles ([\d,]+\.\d)/) || [])[1];
  return { rows, total: total === undefined ? null : n(total) };
}
export function expenses(text) {
  const body = text.split(/Category & Notes Expenses/)[1] || '';
  return [...body.split(/Disclaimer/)[0].matchAll(new RegExp(`${DATE} (.*?) \\$([\\d,]+\\.\\d\\d)`, 'g'))]
    .map(m => ({ date: iso(m[1], m[2], m[3]), note: m[4].trim(), amount: n(m[5]) }));
}
