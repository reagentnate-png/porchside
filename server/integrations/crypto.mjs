/* AES-256-GCM for stored app keys. INTEGRATIONS_KEY is 32 random bytes, base64, kept only on the server. */
import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';
function key() {
  const k = Buffer.from(process.env.INTEGRATIONS_KEY || '', 'base64');
  if (k.length !== 32) throw new Error('INTEGRATIONS_KEY must be 32 bytes, base64');
  return k;
}
export function seal(obj) {
  const iv = randomBytes(12), c = createCipheriv('aes-256-gcm', key(), iv);
  const ct = Buffer.concat([c.update(JSON.stringify(obj), 'utf8'), c.final()]);
  return ['v1', iv.toString('base64'), c.getAuthTag().toString('base64'), ct.toString('base64')].join(':');
}
export function open(s) {
  const [v, iv, tag, ct] = String(s).split(':');
  if (v !== 'v1') throw new Error('unknown secret format');
  const d = createDecipheriv('aes-256-gcm', key(), Buffer.from(iv, 'base64'));
  d.setAuthTag(Buffer.from(tag, 'base64'));
  return JSON.parse(Buffer.concat([d.update(Buffer.from(ct, 'base64')), d.final()]).toString('utf8'));
}
