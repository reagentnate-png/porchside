"""Merge two contact records from the card."""
import pathlib
from playwright.sync_api import sync_playwright
root = pathlib.Path(__file__).resolve().parent.parent; out = root/"test"/"shots"
url = (root/"test"/"local-index.html").as_uri()
errs = []
with sync_playwright() as p:
    b = p.chromium.launch(executable_path="/usr/bin/google-chrome", args=["--no-sandbox"])
    pg = b.new_page(viewport={"width": 1400, "height": 900}); pg.on("pageerror", lambda e: errs.append(str(e)))
    pg.goto(url + "#/soi"); pg.wait_for_timeout(700)
    # set up: a tiered person with history, plus an untiered Lofty duplicate with a different phone and its own history
    ids = pg.evaluate("""() => { const S = porchside.state;
      const a = S.contacts.find(c => c.tier === '1st' && S.acts.some(x => x.tid === c.id));
      a.email = ''; a.notes = 'Kids: two boys'; a.tags = 'golf';
      const ev = S.events[0]; if (!ev.invited.includes(a.id)) ev.invited.push(a.id);
      const d = { id: 'dup1', first: a.first, last: a.last, phone: '(313) 555-0199', email: 'dup@example.com', tier: '', source: 'Lofty', loftyId: '777', loftyNote: { text: 'Wants a bigger yard', at: '2026-11-01', by: 'N' }, notes: 'Met at open house', tags: 'lofty, golf', created: '2026-01-01' };
      S.contacts.push(d); ev.invited.push('dup1');
      S.acts.push({ id: 'x1', at: '2026-12-01', ts: 1, type: 'contact', tid: 'dup1', kind: 'email', outcome: 'sent', note: 'Email from Lofty', src: 'lofty', lcid: 'L1' });
      S.acts.push({ id: 'x2', at: '2026-12-01', ts: 1, type: 'contact', tid: a.id, kind: 'email', outcome: 'sent', note: 'Email from Lofty', src: 'lofty', lcid: 'L1' });
      S.deals.push({ id: 'dl1', type: 'buyer', name: 'x', stage: 'Lead', srcType: 'contact', srcId: 'dup1' });
      S.loftyLeadMap = { 777: 'dup1' };
      porchside.save(); return { a: a.id, phone: a.phone, hist: S.acts.filter(x => x.tid === a.id).length, name: a.first + ' ' + a.last }; }""")
    pg.goto(url + "#/soi"); pg.wait_for_timeout(400)
    pg.evaluate("id => { const b = document.createElement('button'); b.dataset.act = 'open-contact'; b.dataset.id = id; b.id = 'tmpopen'; document.body.appendChild(b); }", ids["a"])
    pg.click("#tmpopen"); pg.wait_for_timeout(300)
    pg.click("#drawer [data-act=merge-contact]"); pg.wait_for_timeout(300)
    print("suggested:", pg.locator("#modal .rows").first.inner_text().replace("\n", " | ")[:160])
    pg.screenshot(path=str(out/"merge-pick.png"))
    pg.click("#modal [data-pick=dup1]"); pg.wait_for_timeout(300)
    print("keeps:", pg.inner_text("#modal h2"), "| conflicts:", pg.locator("#modal .mtable tbody tr").count())
    pg.screenshot(path=str(out/"merge-review.png"), full_page=True)
    print("conflict rows:", [t.replace("\n"," / ") for t in pg.locator("#modal .mtable tbody tr").all_inner_texts()])
    if pg.locator("#modal input[name=m_phone]").count(): pg.check("#modal input[name=m_phone][value=dup]")
    pg.click("#modal [data-y]"); pg.wait_for_timeout(500)
    r = pg.evaluate("""(a) => { const S = porchside.state; const c = S.contacts.find(x => x.id === a);
      return { dupGone: !S.contacts.some(x => x.id === 'dup1'), tier: c.tier, phone: c.phone, email: c.email, loftyId: c.loftyId, note: c.loftyNote && c.loftyNote.text, notes: c.notes, tags: c.tags,
        hist: S.acts.filter(x => x.tid === a).length, orphan: S.acts.filter(x => x.tid === 'dup1').length, deal: S.deals.find(d => d.id === 'dl1').srcId === a,
        ev: S.events[0].invited.filter(i => i === a).length, evDup: S.events[0].invited.includes('dup1'), map: S.loftyLeadMap[777] === a, created: c.created,
        merged: S.acts.some(x => x.tid === a && x.kind === 'merged') }; }""", ids["a"])
    print(r); print("history before:", ids["hist"], "-> after:", r["hist"], "(+1 email moved, -1 duplicate Lofty item, +1 merge note)")
    print("card:", pg.inner_text("#drawer h2"), "| toast:", pg.inner_text("#toast"))
    b.close()
print("ERRORS:", errs or "none")
