/* ============================================================
   Comment ideas for the daily "Engage on people's posts" list.
   Porchside can't read anyone's posts and never posts for you: open their
   profile, pick the idea that fits what they posted, copy it, tweak it,
   and post it yourself. Then tap Engaged.
   ============================================================ */
const COMMENT_IDEAS = [
  ['Big news or a milestone', 'Congrats {first}!! So happy for you!'],
  ['New job or business', 'Congrats on the new move! Wishing you nothing but success!'],
  ['Family or friends photo', 'Such a great picture! Hope you guys are doing well!'],
  ['Trip or travel', 'This looks amazing! Where is this??'],
  ['Food or a night out', 'Okay this looks so good, where is this from?'],
  ['Pet', 'Love this! What is their name?'],
  ['Home project or new place', 'This came out so good! Did you do it all yourself?'],
  ['Workout, game or race', "Let's go!! Love to see it"],
  ['Holiday or new year', 'Happy holidays to you and yours! Hope 2027 is a great one!'],
  ['Anything else', 'Love this {first}! Hope all is well with you!']
];
function commentIdeas(id) {
  const c = byId('contacts', id); if (!c) return;
  const first = String(c.first || '').trim(); const fill = t => t.replace(/ ?\{first\}/g, first ? ' ' + first[0].toUpperCase() + first.slice(1) : '');
  const links = `${c.ig ? `<a class="btn sm pri" href="${esc(c.ig)}" target="_blank" rel="noopener">Open Instagram</a>` : ''}${c.fb ? `<a class="btn sm${c.ig ? '' : ' pri'}" href="${esc(c.fb)}" target="_blank" rel="noopener">Open Facebook</a>` : ''}`;
  const m = modal(`<h2>Comment on ${esc(fullName(c))}'s post</h2>
  <p class="small muted">Porchside can't see their posts and never posts for you. Open their profile, like their latest post, then pick the idea that fits it, copy it and make it yours.</p>
  <div class="inline" style="margin:8px 0 12px">${links}</div>
  <ul class="rows">${COMMENT_IDEAS.map(([k, t], i) => `<li class="row"><div class="row-main"><div class="row-s">${esc(k)}</div><div class="row-t">${esc(fill(t))}</div></div><div class="row-act"><button class="btn sm" data-copy="${i}">Copy</button></div></li>`).join('')}</ul>
  <div class="mf"><button class="btn ghost" data-x>Close</button><button class="btn pri" data-done>I liked and commented</button></div>`, { wide: true });
  m.querySelectorAll('[data-copy]').forEach(b => b.onclick = () => { const t = fill(COMMENT_IDEAS[+b.dataset.copy][1]); (navigator.clipboard ? navigator.clipboard.writeText(t) : Promise.reject()).then(() => toast('Copied'), () => toast(t)); });
  m.querySelector('[data-x]').onclick = closeModal;
  m.querySelector('[data-done]').onclick = () => { logAct('contact', c.id, 'social', 'sent', 'Liked and commented'); closeModal(); toast('Logged: ' + ACT_KINDS.social); rerender(); };
}
document.addEventListener('click', e => {
  const a = e.target.closest('[data-act="comment-ideas"]'); if (!a) return;
  e.preventDefault(); e.stopPropagation(); commentIdeas(a.dataset.id);
}, true);
