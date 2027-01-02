/* Flyer plan signups: buyers who scan a flyer QR code can get its plan on the booking page with a name and email.
   Each signup becomes a contact (or joins the one with the same email or phone), raises a hand as a buyer unless
   they're marked Do Not Call, and shows which flyer it came from. Rows are marked imported once the workspace saved. */
let planBusy = false, planAt = 0;
async function pullPlans(force) {
  if (planBusy || typeof sb === 'undefined' || !sb || typeof me === 'undefined' || !me || !S || S.sample) return;
  if (!force && Date.now() - planAt < 5 * 60 * 1000) return; planBusy = true; planAt = Date.now();
  try {
    const { data, error } = await sb.from('plan_signups').select('*').order('created_at').limit(5000);
    if (error || !data || !data.length) return;
    S.planSignups = S.planSignups || [];
    const added = [], unmarked = [];
    for (const r of data) {
      if (!r.imported_at) unmarked.push(r.id);
      if (S.planSignups.some(x => x.rowId === r.id)) continue;
      const em = String(r.email || '').trim().toLowerCase(), ph = mDigits(r.phone || '');
      let c = S.contacts.find(x => (em && String(x.email || '').toLowerCase() === em) || (ph.length === 10 && allPhones(x).some(p => mDigits(p) === ph)));
      if (!c) { const parts = String(r.name || '').trim().split(/\s+/); c = { id: uid(), first: parts.shift() || '', last: parts.join(' '), phone: '', email: r.email || '', address: '', tier: '', source: 'Website: flyer' + (r.source ? ' ' + r.source.toUpperCase() : ''), tags: '', created: today(), lat: null, lng: null, notes: '' }; S.contacts.push(c); }
      if (!c.email) c.email = r.email || '';
      setPhones(c, [...allPhones(c), r.phone || '']);
      const flyer = r.source ? r.source.toUpperCase() : '';
      const note = ['Got the ' + ((window.NR_PLANS || {})[r.source] || (flyer ? flyer + ' flyer' : 'flyer')) + ' on your booking page' + (flyer ? ' (flyer ' + flyer + ')' : ''),
        r.consent ? 'Agreed to calls and texts on ' + new Date(r.created_at).toLocaleString() + ': "' + (r.consent_text || '') + '"' : 'Did not agree to calls or texts'].join(' · ');
      c.notes = [c.notes, note].filter(Boolean).join('\n');
      if (!c.dnc && !(c.paths || []).includes('buyer')) handRaise(c, ['buyer'], c.timeline || '12+', 0, 'Got a flyer plan on your page');
      logAct('contact', c.id, 'plansignup', r.consent ? 'optin' : 'nooptin', note);
      S.planSignups.unshift({ rowId: r.id, cid: c.id, at: r.created_at, source: r.source || '', consent: !!r.consent });
      added.push(r.id);
    }
    if (added.length) {
      save();
      if (typeof pushCloud === 'function' && me) { clearTimeout(cloudT); cloudDirty = true; await pushCloud(); if (cloudDirty) return; }
      toast(added.length + ' new flyer signup' + (added.length === 1 ? '' : 's'));
    }
    const mark = unmarked.filter(id => S.planSignups.some(x => x.rowId === id));
    if (mark.length) await sb.from('plan_signups').update({ imported_at: new Date().toISOString() }).in('id', mark);
    if (added.length && (route === 'today' || route === 'contacts')) rerender();
  } catch (e) { /* the table may not exist yet, or the network hiccuped; try again on the next visit to Today */ }
  finally { planBusy = false; }
}
/* Check for new flyer signups whenever Today draws */
if (typeof goalsTodaySection === 'function') { const _planToday = goalsTodaySection; goalsTodaySection = function () { setTimeout(() => pullPlans(false), 0); return _planToday(); }; }
