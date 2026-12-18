"""Open contact cards from Today, pause check-ins, and wake on signs of life."""
import pathlib, json
from playwright.sync_api import sync_playwright
root = pathlib.Path(__file__).resolve().parent.parent; out = root/"test"/"shots"
url = (root/"test"/"local-index.html").as_uri()
errs = []
with sync_playwright() as p:
    b = p.chromium.launch(executable_path="/usr/bin/google-chrome", args=["--no-sandbox"])
    pg = b.new_page(viewport={"width": 1400, "height": 900}); pg.on("pageerror", lambda e: errs.append(str(e)))
    pg.goto(url + "#/today"); pg.wait_for_timeout(700)
    # 1. names on Today open the card, in every section of the relationship block
    names = pg.locator(".row .namelink"); print("clickable names on Today:", names.count())
    social = pg.locator("li.row:has(button[data-kind=social]) .namelink").first
    who = social.inner_text(); social.click(); pg.wait_for_timeout(300)
    print("clicked", who, "-> card opened for:", pg.inner_text("#drawer h2"))
    pg.keyboard.press("Escape")
    # 2. pause from the Today row
    row = pg.locator(f"li.row:has(.namelink:text-is('{who}'))").first
    cid = row.locator("[data-act=pause-contact]").get_attribute("data-id")
    row.locator("[data-act=pause-contact]").click(); pg.wait_for_timeout(200)
    pg.screenshot(path=str(out/"pause-modal.png"))
    pg.fill("#pr-other", "Instagram and Facebook inactive"); pg.click("#modal [data-y]"); pg.wait_for_timeout(400)
    st = pg.evaluate("porchside.state"); c = [x for x in st["contacts"] if x["id"] == cid][0]
    print("paused:", c.get("paused"))
    print("still on Today:", pg.locator(f".namelink:text-is('{who}')").count(), "| still in sphere:", any(x["id"] == cid for x in st["contacts"]))
    # 3. sphere list shows them as paused
    pg.goto(url + "#/soi"); pg.wait_for_timeout(500)
    pg.click("[data-act=soi-tier][data-t=paused]"); pg.wait_for_timeout(300)
    print("Paused list:", pg.locator("#soitable tbody tr").count(), "row(s) | next touch cell:", pg.locator("#soitable tbody tr").first.inner_text().split("\t")[4] if pg.locator("#soitable tbody tr").count() else None)
    pg.locator("#soitable tbody tr").first.click(); pg.wait_for_timeout(300)
    print("card banner:", pg.locator("#drawer .callout.warn b").inner_text(), "| rhythm list shown:", pg.locator("#drawer .rhythm li").count())
    pg.screenshot(path=str(out/"pause-card.png"))
    pg.keyboard.press("Escape")
    # 4. a Lofty sign of life wakes them
    pg.evaluate("""(cid) => { const S = porchside.state; const c = S.contacts.find(x => x.id === cid); c.loftyId = '9001'; porchside.save(); }""", cid)
    woke = pg.evaluate("""() => { const ev = [{ id: 'w1', kind: 'site', listId: 3, leadId: '9001', at: Date.now(), lead: {}, activities: [{ type: 'Favorite', text: 'Favorite', address: '12 Maple St' }] }]; return true; }""")
    # call the app's own Lofty handler through the module scope is not possible; simulate via the relay path in loftytest instead.
    # 5. a logged conversation wakes them (the other sign of life), shown in "Back from pause"
    pg.goto(url + "#/soi"); pg.wait_for_timeout(400); pg.click("[data-act=soi-tier][data-t=paused]"); pg.wait_for_timeout(200)
    pg.locator("#soitable tbody tr").first.click(); pg.wait_for_timeout(300)
    pg.click("[data-act=resume-contact]"); pg.wait_for_timeout(300)
    st = pg.evaluate("porchside.state"); c = [x for x in st["contacts"] if x["id"] == cid][0]
    print("after Resume button:", "paused" in c, "| history:", [a["note"] for a in st["acts"] if a["tid"] == cid and a["kind"] in ("paused", "resumed")])
    # 6. pause again, then log "Called, talked" on the card: a conversation wakes them and they show under "Back from pause"
    print("card open before second pause:", pg.inner_text("#drawer h2") if pg.locator("#drawer").count() else None, "| expected:", who)
    pg.locator("#drawer [data-act=pause-contact]").click(); pg.wait_for_timeout(200); pg.click("#modal [data-y]"); pg.wait_for_timeout(300)
    pg.locator("#drawer [data-act=quicklog][data-kind=call][data-out=conv]").click(); pg.wait_for_timeout(400)
    st = pg.evaluate("porchside.state"); c = [x for x in st["contacts"] if x["id"] == cid][0]
    print("after logging a conversation, paused:", "paused" in c, "| wakes:", [w["why"] for w in st.get("wakes", [])])
    pg.keyboard.press("Escape"); pg.goto(url + "#/today"); pg.wait_for_timeout(500)
    print("Today 'Back from pause':", pg.locator("#wakes + ul li").count(), "|", pg.locator("#wakes + ul li").first.inner_text().replace("\n", " ")[:120])
    pg.screenshot(path=str(out/"pause-today.png"))
    print("ERRORS:", errs or "none")
