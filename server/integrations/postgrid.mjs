/* PostGrid's letter updates. PostGrid calls /integrations/hooks/postgrid whenever a letter or postcard
   changes. Every call must carry PostGrid's signature, made with the webhook secret that only PostGrid
   and this server hold. Test orders are ignored. Each piece is one row in public.mail_pieces. */
import { createHmac, timingSafeEqual } from 'node:crypto';

const MAX_AGE = 24 * 3600e3; /* PostGrid retries for up to 7 hours */
const same = (a, b) => a.length === b.length && timingSafeEqual(a, b);
const mac = (secret, text) => createHmac('sha256', secret).update(text).digest();

/* Returns the event, or null when the signature is missing, wrong or too old. Takes both of PostGrid's formats. */
export function readEvent(raw, header, secret, now = Date.now()) {
  if (!secret || secret.length < 20) return null;
  const body = String(raw).trim();
  try {
    const jwt = body.replace(/^"|"$/g, '').match(/^([\w-]+)\.([\w-]+)\.([\w-]+)$/);
    if (jwt) {
      if (JSON.parse(Buffer.from(jwt[1], 'base64url')).alg !== 'HS256') return null;
      if (!same(mac(secret, jwt[1] + '.' + jwt[2]), Buffer.from(jwt[3], 'base64url'))) return null;
      const p = JSON.parse(Buffer.from(jwt[2], 'base64url'));
      if (p.iat && Math.abs(now - p.iat * 1000) > MAX_AGE) return null;
      return p;
    }
    const parts = Object.fromEntries(String(header || '').split(',').map(x => { const i = x.indexOf('='); return [x.slice(0, i).trim(), x.slice(i + 1).trim()]; }));
    const t = Number(parts.t); if (!t || !parts.v1) return null;
    if (Math.abs(now - (t < 1e11 ? t * 1000 : t)) > MAX_AGE) return null;
    const want = mac(secret, parts.t + '.' + raw), got = /^[0-9a-f]{64}$/i.test(parts.v1) ? Buffer.from(parts.v1, 'hex') : Buffer.from(parts.v1, 'base64');
    return same(want, got) ? JSON.parse(raw) : null;
  } catch { return null; }
}

const clip = (s, n) => String(s ?? '').replace(/\s+/g, ' ').trim().slice(0, n);
const detroitDay = v => { const d = new Date(v || Date.now()); return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Detroit' }).format(isNaN(d) ? new Date() : d); };
const IMB = ['entered_mail_stream', 'out_for_delivery', 'returned_to_sender'], STATUS = ['ready', 'printing', 'processed_for_delivery', 'completed', 'cancelled'];

/* The few fields Porchside needs, or null for anything that isn't a real letter or postcard */
export function pieceOf(ev) {
  const m = String(ev && ev.type).match(/^(letter|postcard)\.(created|updated)$/), o = ev && ev.data;
  if (!m || !o || typeof o !== 'object' || o.live !== true || !/^[\w-]{5,80}$/.test(String(o.id || '')) || !STATUS.includes(o.status)) return null;
  const to = o.to && typeof o.to === 'object' ? o.to : {};
  const imb = IMB.includes(o.imbStatus) ? o.imbStatus : null, out = ['processed_for_delivery', 'completed'].includes(o.status) || !!imb;
  return { order: o.id, kind: m[1], status: o.status, imb, imbOn: imb ? detroitDay(o.imbDate || o.updatedAt) : null,
    name: clip([to.firstName, to.lastName].filter(Boolean).join(' ') || to.companyName, 200),
    address: clip([to.addressLine1, to.addressLine2, to.city, [to.provinceOrState, to.postalOrZip].filter(Boolean).join(' ')].filter(Boolean).join(', '), 300),
    description: clip(o.description, 120), mailedOn: out ? detroitDay(o.updatedAt) : null };
}

export const mailDb = pool => ({
  save: (owner, p) => pool.query(`insert into public.mail_pieces as m (owner_id, order_id, kind, status, imb_status, imb_on, to_name, to_address, description, mailed_on)
      values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)
    on conflict (owner_id, order_id) do update set
      status = case when public.mail_rank(excluded.status) > public.mail_rank(m.status) then excluded.status else m.status end,
      imb_status = case when public.mail_rank(excluded.imb_status) > public.mail_rank(m.imb_status) then excluded.imb_status else m.imb_status end,
      imb_on = case when public.mail_rank(excluded.imb_status) > public.mail_rank(m.imb_status) then excluded.imb_on else m.imb_on end,
      mailed_on = coalesce(m.mailed_on, excluded.mailed_on), updated_at = now()
    where public.mail_rank(excluded.status) > public.mail_rank(m.status) or public.mail_rank(excluded.imb_status) > public.mail_rank(m.imb_status)`,
    [owner, p.order, p.kind, p.status, p.imb, p.imbOn, p.name, p.address, p.description, p.mailedOn])
});

/* 200 tells PostGrid we have it; anything else makes PostGrid try again later. */
export function createPostgridHook({ db, owner, secret, log = console }) {
  return async (raw, header) => {
    if (!secret || !owner) return 503;
    const ev = readEvent(raw, header, secret); if (!ev) return 401;
    const p = pieceOf(ev); if (!p) return 200;
    try { await db.save(owner, p); return 200; } catch (e) { log.error('postgrid: ' + e.message); return 500; }
  };
}
