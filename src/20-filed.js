/* ============================================================
   Deal emails filed from Gmail.
   Label an email "File it" in Gmail and a helper saves it to the deal
   and to the person here, in the table filed_emails. They show in the
   person's History with a link back to the email and to any files saved
   in Drive. Read only: they aren't touches, and nothing is written to
   your saved record, so an open tab can't wipe them.
   ============================================================ */
let filedList = [], filedAt = 0, filedBusy = false;
function filedPull() {
  if (filedBusy || typeof sb === 'undefined' || !sb || typeof me === 'undefined' || !me || !S || S.sample) return;
  if (Date.now() - filedAt < 5 * 60 * 1000) return;
  filedBusy = true;
  sb.from('filed_emails').select('id, contact_id, deal, email_at, sender, subject, summary, link, files').neq('contact_id', '').order('email_at', { ascending: false }).limit(500)
    .then(({ data, error }) => { if (error || !data) return; const had = JSON.stringify(filedList); filedList = data; if (had !== JSON.stringify(data) && detailOpen && detailOpen.type === 'contact' && filedFor(detailOpen.id).length && !filedTyping()) reopenDetail(); })
    .catch(() => {})
    .finally(() => { filedAt = Date.now(); filedBusy = false; });
}
/* Don't redraw a card while something is being typed on it */
const filedTyping = () => { const a = document.activeElement; return !!(a && a.closest && a.closest('#drawer') && /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName)); };
const filedFor = id => filedList.filter(r => r.contact_id === id);
const filedLink = (u, host) => { try { const x = new URL(u); return x.protocol === 'https:' && x.hostname === host ? x.href : ''; } catch (e) { return ''; } };
const filedDay = r => new Date(r.email_at).toLocaleDateString('en-CA', { timeZone: 'America/Detroit' });
function filedRow(r) {
  const link = filedLink(r.link, 'mail.google.com');
  const files = (Array.isArray(r.files) ? r.files : []).map(f => { const u = filedLink(f && f.url, 'drive.google.com'); return u ? `<a href="${esc(u)}" target="_blank" rel="noopener">${esc(f.name || 'File')}</a>` : ''; }).filter(Boolean);
  return `<li class="filed"><time>${niceDate(filedDay(r))}</time><div>${sico('email')} <b>Email filed</b>${r.deal ? ' · ' + esc(r.deal) : ''}<div class="muted">${esc(r.summary || r.subject)}</div><div class="small">From ${esc(r.sender)}${link ? ` · <a href="${esc(link)}" target="_blank" rel="noopener">Open email</a>` : ''}${files.length ? ' · ' + files.join(', ') : ''}</div></div></li>`;
}
