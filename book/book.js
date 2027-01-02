/* Buyer consult booking page. With ?for=consult it books a general consultation instead: same open times, no buyer questions. Talks only to four database functions: open times, book, view and cancel. */
(function () {
  'use strict';
  var API = window.BOOK_API || 'https://ep-noisy-lake-bnma799m.apirest.c-10.us-east-2.aws.neon.tech/neondb/rest/v1/rpc/';
  var PAGE = 'buyer-consult', TZ = 'America/Detroit', PHONE = '(734) 299-1209';
  var app = document.getElementById('app'), q = new URLSearchParams(location.search);
  var src = (q.get('src') || '').replace(/[^a-z0-9-]/gi, '').slice(0, 40);
  var open = null, day = '', slot = '', gen = q.get('for') === 'consult', came = {};
  if (gen) { try { came = JSON.parse(sessionStorage.getItem('nr_consult') || '{}') || {}; } catch (e) { came = {}; } }
  var TOPICS = { buying: 'Buying', selling: 'Selling', investing: 'Investing', renting: 'Renting', question: 'A question', unsure: 'Not sure yet' };
  var FORMATS = { phone: 'Phone call', video: 'Video call', person: 'In person' };
  var NEXT = { phone: 'Nathaniel will call you at the number you gave.', video: 'Nathaniel will send you the video link before we meet.', person: 'Nathaniel will reach out to settle on a place to meet.' };

  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function $(id) { return document.getElementById(id); }
  function f(iso, o) { o.timeZone = TZ; return new Intl.DateTimeFormat('en-US', o).format(new Date(iso)); }
  function dayKey(iso) { return new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(iso)); }
  function longDay(iso) { return f(iso, { weekday: 'long', month: 'long', day: 'numeric' }); }
  function time(iso) { return f(iso, { hour: 'numeric', minute: '2-digit' }); }
  /* The database only answers requests that carry a visitor token. This asks for one and reuses it until it runs out. */
  var visitor = null;
  function token() {
    if (visitor && visitor.expires_at * 1000 > Date.now() + 60000) return Promise.resolve(visitor.token);
    return fetch(window.BOOK_AUTH || 'https://ep-noisy-lake-bnma799m.neonauth.c-10.us-east-2.aws.neon.tech/neondb/auth/token/anonymous').then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); }).then(function (t) { visitor = t; return t.token; });
  }
  function rpc(name, body) {
    return token().then(function (t) { return fetch(API + name, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + t }, body: JSON.stringify(body) }); })
      .then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); });
  }
  function fallback(t) { app.innerHTML = '<div class="ticket"><p class="when">' + esc(t) + '</p><p>Call or text <a href="tel:+17342991209">' + PHONE + '</a> and we\'ll find a time.</p></div>'; }

  /* ---------- picking a time ---------- */
  function days() { var out = [], seen = {}; open.slots.forEach(function (s) { var k = dayKey(s); if (!seen[k]) { seen[k] = { k: k, first: s, slots: [] }; out.push(seen[k]); } seen[k].slots.push(s); }); return out; }
  function drawTimes() {
    var ds = days(); if (!ds.some(function (d) { return d.k === day; })) day = ds[0].k;
    $('days').innerHTML = ds.map(function (d) { return '<button type="button" class="day" data-day="' + d.k + '" aria-pressed="' + (d.k === day) + '" aria-label="' + esc(longDay(d.first)) + '"><small>' + esc(f(d.first, { weekday: 'short' })) + '</small><b>' + esc(f(d.first, { day: 'numeric' })) + '</b><small>' + esc(f(d.first, { month: 'short' })) + '</small></button>'; }).join('');
    var cur = ds.filter(function (d) { return d.k === day; })[0];
    $('dayname').textContent = longDay(cur.first);
    $('times').innerHTML = cur.slots.map(function (s) { return '<button type="button" class="time" data-slot="' + s + '" aria-pressed="' + (s === slot) + '">' + esc(time(s)) + '</button>'; }).join('');
    $('chosen').innerHTML = slot ? '<b>' + esc(longDay(slot)) + ' at ' + esc(time(slot)) + '</b>' : 'Pick a time above and it will show here.';
  }
  function CTA() { return gen ? 'Book my time' : 'Book my consult'; }
  function radios(name, opts) { return '<div class="pick">' + Object.keys(opts).map(function (k) { return '<label><input type="radio" name="' + name + '" value="' + k + '"> ' + opts[k] + '</label>'; }).join('') + '</div>'; }

  /* The general consultation: their words, no buyer questions */
  function head() {
    if (!gen) return;
    document.title = 'Book a consultation | Nathaniel Richards | LPT Realty';
    document.querySelector('h1').textContent = 'Book a consultation';
    document.querySelector('.sub').textContent = (open ? open.len + ' minutes' : 'Some time') + ' to talk through whatever is on your mind: buying, selling, investing, renting or just a question. Booking doesn\'t commit you to anything.';
  }
  function aboutGeneral() {
    return '<section class="step"><h2>2. What to talk about</h2><p class="hint">A few words are fine. They help me come prepared.</p>' +
      '<label class="f" for="motivation">What would you like to talk about?</label><textarea id="motivation" maxlength="1000"></textarea>' +
      '<fieldset><legend>Have you signed an agreement with another agent?</legend>' + radios('has_agent', { no: 'No', yes: 'Yes', unsure: 'Not sure' }) + '</fieldset></section>';
  }
  function form() {
    head();
    app.innerHTML =
      '<section class="step"><h2>1. Pick a time</h2><p class="hint">Times are Eastern. Each consult is ' + open.len + ' minutes.</p><div class="days" id="days"></div><h3 id="dayname"></h3><div class="times" id="times"></div></section>' +
      '<form id="f" novalidate>' +
      (gen ? aboutGeneral() : '<section class="step"><h2>2. Your move</h2><p class="hint">Short answers are fine. They help me come prepared.</p>' +
      '<label class="f" for="area">Where would you like to live?</label><input id="area" type="text" maxlength="300" placeholder="Cities, neighborhoods or a commute you need">' +
      '<label class="f" for="motivation">What has you thinking about a move?</label><textarea id="motivation" maxlength="1000"></textarea>' +
      '<fieldset><legend>When would you like to be in your new home?</legend>' + radios('timeline', { '0-3': 'In the next 3 months', '3-6': '3 to 6 months', '6-12': '6 to 12 months', '12+': 'Over a year, or just looking' }) + '</fieldset>' +
      '<fieldset><legend>Where are you with financing?</legend>' + radios('financing', { 'approved': 'Pre-approved', 'talking': 'Talking with a lender', 'not-started': 'Haven\'t started', 'cash': 'Paying cash', 'unsure': 'Not sure' }) + '</fieldset>' +
      '<fieldset><legend>Have you signed an agreement with another agent?</legend>' + radios('has_agent', { no: 'No', yes: 'Yes', unsure: 'Not sure' }) + '</fieldset></section>') +
      '<section class="step"><h2>3. How to reach you</h2>' +
      '<label class="f" for="name">Your name</label><input id="name" type="text" autocomplete="name" maxlength="120">' +
      '<label class="f" for="phone">Mobile phone</label><input id="phone" type="tel" autocomplete="tel" maxlength="40">' +
      '<label class="f" for="email">Email</label><input id="email" type="email" autocomplete="email" maxlength="200">' +
      '<fieldset><legend>How would you like to meet?</legend>' + radios('format', FORMATS) + '</fieldset>' +
      (gen ? '' : '<label class="f" for="note">Anything else to know before we talk? <span class="opt">(optional)</span></label><textarea id="note" maxlength="1000"></textarea>') +
      '<label class="check"><input id="consent" type="checkbox"> <span id="consentText">Optional: I agree that Nathaniel Richards of LPT Realty may call and text me at the number above about ' + (gen ? 'my real estate plans' : 'buying a home') + ', including with automated technology. Consent isn\'t required to book' + (gen ? ', or to buy or sell' : ' or to buy') + '. Message and data rates may apply. Reply STOP to opt out.</span></label>' +
      '<p class="fine" style="margin-top:14px">Nathaniel will use your phone and email to confirm this consult.</p>' +
      '<input class="hp" id="website" type="text" tabindex="-1" autocomplete="off" aria-hidden="true">' +
      '<div class="chosen" id="chosen" aria-live="polite"></div>' +
      '<p class="err" id="err" role="alert"></p><button class="go" id="go" type="submit">' + CTA() + '</button></section></form>';
    if (gen) {
      var picked = (came.topics || []).map(function (t) { return TOPICS[t]; }).filter(Boolean).join(', ');
      $('motivation').value = [picked, came.message].filter(Boolean).join('. ').slice(0, 1000);
      ['name', 'phone', 'email'].forEach(function (k) { if (came[k]) $(k).value = String(came[k]).slice(0, 200); });
    }
    drawTimes();
    $('f').addEventListener('submit', submit);
  }
  app.addEventListener('click', function (e) {
    var d = e.target.closest('[data-day]'), s = e.target.closest('[data-slot]');
    if (d) { day = d.dataset.day; drawTimes(); var nd = app.querySelector('[data-day="' + day + '"]'); if (nd) nd.focus(); }
    if (s) { slot = s.dataset.slot; drawTimes(); var ns = app.querySelector('[data-slot="' + slot + '"]'); if (ns) ns.focus(); }
  });
  function val(id) { return $(id).value.trim(); }
  function radio(n) { var r = app.querySelector('input[name=' + n + ']:checked'); return r ? r.value : ''; }
  function submit(e) {
    e.preventDefault(); var err = $('err'), go = $('go'); err.textContent = '';
    function bad(msg, el) { err.textContent = msg; if (el) { el.focus({ preventScroll: true }); el.scrollIntoView({ block: 'center' }); } }
    function first(n) { return app.querySelector('input[name=' + n + ']'); }
    if (!slot) return bad('Please pick a time first.', app.querySelector('.time'));
    if (gen) { if (val('motivation').length < 2) return bad('Please add what you\'d like to talk about.', $('motivation')); }
    else {
    if (val('area').length < 2) return bad('Please add where you\'d like to live.', $('area'));
    if (val('motivation').length < 2) return bad('Please add what has you thinking about a move.', $('motivation'));
    if (!radio('timeline')) return bad('Please choose when you\'d like to be in your new home.', first('timeline'));
    if (!radio('financing')) return bad('Please choose where you are with financing.', first('financing'));
    }
    if (!radio('has_agent')) return bad('Please say whether you\'ve signed with another agent.', first('has_agent'));
    if (val('name').length < 2) return bad('Please add your name.', $('name'));
    if (val('phone').replace(/\D/g, '').length < 10) return bad('Please add your phone number with the area code.', $('phone'));
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(val('email'))) return bad('Please check your email address.', $('email'));
    if (!radio('format')) return bad('Please choose how you\'d like to meet.', first('format'));
    if (val('website')) { fallback('Thank you.'); return; }
    var ok = $('consent').checked;
    go.disabled = true; go.textContent = 'Booking…';
    rpc('booking_create', { p_page: PAGE, p_starts: slot, p_data: { kind: gen ? 'general' : 'buyer', name: val('name'), email: val('email'), phone: val('phone'), area: gen ? '' : val('area'), motivation: val('motivation'), timeline: radio('timeline'), financing: radio('financing'), has_agent: radio('has_agent'), format: radio('format'), note: gen ? '' : val('note'), source: src, consent: ok, consent_text: ok ? $('consentText').textContent.replace(/^Optional: /, '').trim() : '' } })
      .then(function (r) {
        if (r.ok) { var u = new URL(location.href); u.search = '?b=' + r.token; history.replaceState(null, '', u); done({ token: r.token, first: val('name').split(/\s+/)[0], starts: r.starts, ends: r.ends, format: r.format, kind: gen ? 'general' : 'buyer', status: 'booked' }, true); return; }
        go.disabled = false; go.textContent = CTA();
        if (r.why === 'taken') {
          return rpc('booking_open', { p_page: PAGE }).then(function (o) { open = o; slot = ''; if (!o.slots.length) { fallback('That time was just booked, and no others are open right now.'); return; } drawTimes(); bad('That time was just taken. Please pick another; your answers are still here.', app.querySelector('.time')); });
        }
        if (r.why === 'already') return bad('You already have a consult booked. To change it, use the link on your confirmation page, or call or text ' + PHONE + '.');
        if (r.why === 'missing') return bad('Something is missing. Please check your answers and try again.');
        bad('Online booking is paused right now. Please call or text ' + PHONE + '.');
      })
      .catch(function () { go.disabled = false; go.textContent = CTA(); bad('That didn\'t go through. Please try again in a minute, or call or text ' + PHONE + '.'); });
  }

  /* ---------- confirmation: also what the private link opens later ---------- */
  function stamp(iso) { return new Date(iso).toISOString().replace(/[-:]|\.\d{3}/g, ''); }
  function done(b, fresh) {
    gen = b.kind === 'general'; var again = '/book/' + (gen ? '?for=consult' : ''), title = (gen ? 'Consultation' : 'Buyer consult') + ' with Nathaniel Richards, LPT Realty', link = location.origin + '/book/?b=' + b.token;
    if (b.status === 'cancelled') { document.querySelector('h1').textContent = 'Your consult is cancelled'; document.querySelector('.sub').textContent = 'No problem. You can pick a new time whenever you\'re ready.'; app.innerHTML = '<div class="btns"><a class="btn pri" href="' + again + '">Pick a new time</a></div>'; return; }
    var past = new Date(b.ends) < new Date();
    var plan = window.nrPlanLink ? window.nrPlanLink(src) : null;
    document.title = 'You\'re booked | Nathaniel Richards | LPT Realty';
    document.querySelector('h1').textContent = fresh ? 'You\'re booked, ' + b.first : past ? 'Thanks for meeting, ' + b.first : gen ? 'Your consultation' : 'Your buyer consult';
    document.querySelector('.sub').textContent = past ? 'Want to talk again? Call or text ' + PHONE + '.' : NEXT[b.format];
    var details = NEXT[b.format] + '\n' + (gen ? '' : '\nYour prep packet: ' + location.origin + '/book/prep/') + '\nChange or cancel: ' + link + '\nQuestions: ' + PHONE;
    var g = 'https://calendar.google.com/calendar/render?action=TEMPLATE&text=' + encodeURIComponent(title) + '&dates=' + stamp(b.starts) + '/' + stamp(b.ends) + '&details=' + encodeURIComponent(details);
    var ics = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Porchside//Consult//EN', 'BEGIN:VEVENT', 'UID:' + b.token + '@porchsidecrm.com', 'DTSTAMP:' + stamp(new Date().toISOString()), 'DTSTART:' + stamp(b.starts), 'DTEND:' + stamp(b.ends), 'SUMMARY:' + title.replace(/,/g, '\\,'), 'DESCRIPTION:' + details.replace(/,/g, '\\,').replace(/\n/g, '\\n'), 'BEGIN:VALARM', 'TRIGGER:-PT1H', 'ACTION:DISPLAY', 'DESCRIPTION:' + (gen ? 'Consultation' : 'Buyer consult') + ' in 1 hour', 'END:VALARM', 'END:VEVENT', 'END:VCALENDAR'].join('\r\n');
    app.innerHTML = '<div class="ticket"><p class="when">' + esc(longDay(b.starts)) + '<br>' + esc(time(b.starts)) + ' to ' + esc(time(b.ends)) + '</p><p>' + esc(FORMATS[b.format]) + ' · Eastern Time</p></div>' +
      (past ? '' : '<h2>Save it</h2><div class="btns"><a class="btn" target="_blank" rel="noopener" href="' + esc(g) + '">Add to Google Calendar</a><a class="btn" id="ics" download="' + (gen ? 'consultation' : 'buyer-consult') + '.ics" href="data:text/calendar;charset=utf-8,' + encodeURIComponent(ics) + '">Apple or Outlook calendar</a></div>' +
      (fresh && plan ? '<div class="panel"><h2>Your ' + esc(plan.title) + '</h2><p>Here is the copy you asked for. Bring any questions to our consult.</p><a class="btn pri" href="' + esc(plan.href) + '" download="' + esc(plan.file) + '">Download it</a></div>' : '') +
      (gen ? '' : '<div class="panel"><h2>Get ready in 10 minutes</h2><p>Your prep packet has what we\'ll cover, a few things to think about, and what a lender usually asks for.</p><a class="btn pri" href="/book/prep/">Open my prep packet</a></div>') +
      '<p class="fine">Need to change your time? Cancel below, then pick a new one. This page\'s link is private to you, so save it or add the consult to your calendar to get back here.</p><button type="button" class="linkb" id="cancel">Cancel my consult</button><p class="err" id="cerr" role="alert"></p>');
    var c = $('cancel'); if (c) c.addEventListener('click', function () {
      if (c.dataset.sure !== '1') { c.dataset.sure = '1'; c.textContent = 'Tap again to cancel my consult'; return; }
      c.disabled = true; rpc('booking_cancel', { p_token: b.token }).then(function (r) { if (!r.ok) throw 0; b.status = 'cancelled'; done(b); }).catch(function () { c.disabled = false; $('cerr').textContent = 'That didn\'t go through. Please call or text ' + PHONE + '.'; });
    });
    if (fresh) { window.scrollTo(0, 0); var h = document.querySelector('h1'); h.tabIndex = -1; h.focus({ preventScroll: true }); }
  }

  /* ---------- flyer plan without booking: a flyer QR code adds ?src=<keyword>. A buyer can get that flyer
     with a name and email here; the signup lands in plan_signups and Porchside imports it as a buyer hand-raise. ---------- */
  var PLAN_CONSENT = 'I agree that Nathaniel Richards of LPT Realty may call and text me at the number above about buying a home, including with automated technology. Consent isn\'t required to get this download or to buy. Message and data rates may apply. Reply STOP to opt out.';
  function planPanel(p) {
    var box = document.createElement('section'); box.className = 'panel planbox'; box.id = 'planbox';
    box.innerHTML = '<h2>Just want the ' + esc(p.title) + '?</h2><p>Get it now with your name and email. Booking a consult is optional.</p>' +
      '<form id="pf" novalidate><label class="f" for="pname">Your name</label><input id="pname" type="text" autocomplete="name" maxlength="120">' +
      '<label class="f" for="pemail">Email</label><input id="pemail" type="email" autocomplete="email" maxlength="200">' +
      '<label class="f" for="pphone">Mobile phone <span class="opt">(optional)</span></label><input id="pphone" type="tel" autocomplete="tel" maxlength="40">' +
      '<label class="check"><input id="pconsent" type="checkbox"> <span>Optional: ' + esc(PLAN_CONSENT) + '</span></label>' +
      '<input class="hp" id="pweb" type="text" tabindex="-1" autocomplete="off" aria-hidden="true">' +
      '<p class="err" id="perr" role="alert"></p><button class="go" id="pgo" type="submit">Get the ' + esc(p.title) + '</button></form>';
    app.parentNode.insertBefore(box, app);
    var pf = $('pf'); pf.addEventListener('submit', function (e) {
      e.preventDefault(); var perr = $('perr'), pgo = $('pgo'); perr.textContent = '';
      var name = $('pname').value.trim(), email = $('pemail').value.trim(), phone = $('pphone').value.trim(), ok = $('pconsent').checked;
      function show() { box.innerHTML = '<h2>Here is your ' + esc(p.title) + '</h2><p>Thanks, ' + esc(name.split(/\s+/)[0] || 'friend') + '. When you want to talk it through, pick a consult time below.</p><a class="btn pri" href="' + esc(p.href) + '" download="' + esc(p.file) + '">Download it</a>'; }
      if ($('pweb').value) { show(); return; }
      if (name.length < 2) { perr.textContent = 'Please add your name.'; $('pname').focus(); return; }
      if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) { perr.textContent = 'Please check your email address.'; $('pemail').focus(); return; }
      if (ok && phone.replace(/\D/g, '').length < 10) { perr.textContent = 'Please add your phone number with the area code, or untick the box about calls and texts.'; $('pphone').focus(); return; }
      pgo.disabled = true; pgo.textContent = 'Sending…';
      token().then(function (t) { return fetch(API.replace(/rpc\/$/, 'plan_signups'), { method: 'POST', headers: { 'Content-Type': 'application/json', Prefer: 'return=minimal', Authorization: 'Bearer ' + t }, body: JSON.stringify({ name: name, email: email, phone: phone || null, source: src || null, consent: ok, consent_text: ok ? PLAN_CONSENT : null }) }); })
        .then(function (r) { if (!r.ok) throw new Error(r.status); show(); })
        .catch(function () { pgo.disabled = false; pgo.textContent = 'Get the ' + p.title; perr.textContent = 'That didn\'t go through. Please try again in a minute, or call or text ' + PHONE + '.'; });
    });
  }

  var tok = q.get('b') || '';
  if (/^[0-9a-f-]{36}$/i.test(tok)) {
    rpc('booking_view', { p_token: tok }).then(function (r) { if (!r.ok) return fallback('We couldn\'t find that booking.'); r.token = tok; done(r); }).catch(function () { fallback('We couldn\'t load your booking right now.'); });
  } else {
    head(); var plan0 = window.nrPlanLink && !gen ? window.nrPlanLink(src) : null; if (plan0) planPanel(plan0);
    rpc('booking_open', { p_page: PAGE }).then(function (o) { if (!o.open) return fallback('Online booking is paused right now.'); if (!o.slots.length) return fallback('No times are open online right now.'); open = o; form(); }).catch(function () { fallback('We couldn\'t load open times right now.'); });
  }
})();
