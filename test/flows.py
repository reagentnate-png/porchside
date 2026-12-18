"""Exercise the relationship-desk flows: hand-raise -> Lofty, events, talking points, Insider library, Lofty CSV round trip."""
import pathlib, csv, io
from playwright.sync_api import sync_playwright

root = pathlib.Path(__file__).resolve().parent.parent
url = (root / "test" / "local-index.html").as_uri()
out = root / "test" / "shots"
errs = []
with sync_playwright() as p:
    b = p.chromium.launch(executable_path="/usr/bin/google-chrome", args=["--no-sandbox"])
    ctx = b.new_context(viewport={"width": 1400, "height": 900}, accept_downloads=True)
    pg = ctx.new_page()
    pg.on("pageerror", lambda e: errs.append("pageerror: " + str(e)))
    for r in ["today", "soi", "expireds", "pipeline", "plans", "plans/insider", "goals", "settings"]:
        pg.goto(url + "#/" + r); pg.wait_for_timeout(400)
        if "Something went wrong" in pg.inner_text("#main")[:60]: errs.append(f"{r} crashed: " + pg.inner_text("#main")[:300])
    # Today: relationship block present
    pg.goto(url + "#/today"); pg.wait_for_timeout(500)
    print("today sections:", [h.inner_text() for h in pg.locator("#main h2, #main h3").all()][:14])
    print("handoffs:", pg.locator("[data-act=handoff-done]").count(), "talking-points buttons:", pg.locator("[data-act=call-script]").count(), "social rows:", pg.locator("[data-act=log-now][data-kind=social]").count())
    pg.click("[data-act=call-script] >> nth=0"); pg.wait_for_timeout(200); pg.screenshot(path=str(out / "f-callscript.png")); pg.keyboard.press("Escape")
    before = pg.locator("[data-act=log-now][data-kind=social]").count()
    pg.click("[data-act=log-now][data-kind=social] >> nth=0"); pg.wait_for_timeout(300)
    print("social due after logging one:", before, "->", pg.locator("[data-act=log-now][data-kind=social]").count(), "(should stay 5 if more are due)")
    pg.click("[data-act=handoff-done] >> nth=0"); pg.wait_for_timeout(300)
    print("handoffs after done:", pg.locator("[data-act=handoff-done]").count())
    # hand-raise from a contact
    pg.goto(url + "#/soi"); pg.wait_for_timeout(400)
    pg.click("[data-act=soi-tier][data-t='1st'] >> nth=-1"); pg.wait_for_timeout(300)
    pg.click("tbody tr.click >> nth=2"); pg.wait_for_timeout(300)
    pg.screenshot(path=str(out / "f-drawer.png"))
    pg.click("#drawer [data-act=hand-raise]"); pg.wait_for_timeout(200)
    pg.check("#hrf input[value=seller]"); pg.check("#hrf input[value=buyer]"); pg.check("#hrf input[value='0-3']")
    pg.fill("#hrf input[name=note]", "Relocating for work in March"); pg.wait_for_timeout(100)
    pg.screenshot(path=str(out / "f-handraise.png"))
    print("preview:", pg.inner_text("#hrprev").replace("\n", " | ")[:220])
    pg.click("#hrf button.pri"); pg.wait_for_timeout(300)
    st = pg.evaluate("JSON.parse(localStorage.getItem('porchside-v1'))")
    c = [x for x in st["contacts"] if x.get("handoff") == "pending"]
    print("pending after hand-raise:", [(x["first"], x.get("paths"), x.get("stages"), x.get("timeline")) for x in c])
    # events
    pg.keyboard.press("Escape"); pg.goto(url + "#/soi"); pg.wait_for_timeout(300)
    pg.click("[data-act=open-event] >> nth=0"); pg.wait_for_timeout(300)
    pg.check("[data-att] >> nth=0"); pg.wait_for_timeout(100); pg.screenshot(path=str(out / "f-event.png")); pg.click("#modal [data-x]"); pg.wait_for_timeout(200)
    pg.click("[data-act=new-event]"); pg.fill("#evf input[name=name]", "Spring plant day"); pg.fill("#evf input[name=date]", "2027-04-17"); pg.click("#evf button.pri"); pg.wait_for_timeout(300)
    st = pg.evaluate("JSON.parse(localStorage.getItem('porchside-v1'))")
    print("events:", [(e["name"], e["date"], len(e["invited"]), len(e["attended"])) for e in st["events"]])
    # rhythm setting change
    pg.goto(url + "#/goals"); pg.wait_for_timeout(400); pg.screenshot(path=str(out / "f-goals.png"), full_page=False)
    pg.fill("[data-rh='3rd+|call']", "180"); pg.press("[data-rh='3rd+|call']", "Tab"); pg.wait_for_timeout(300)
    st = pg.evaluate("JSON.parse(localStorage.getItem('porchside-v1'))")
    print("3rd+ rhythm:", st["settings"]["rhythm"]["3rd+"])
    # Lofty export -> import round trip
    pg.goto(url + "#/settings"); pg.wait_for_timeout(300)
    with pg.expect_download() as dl: pg.click("[data-act=export-lofty]")
    path = dl.value.path(); text = pathlib.Path(path).read_text()
    rows = list(csv.reader(io.StringIO(text))); print("lofty export rows:", len(rows) - 1, "header:", rows[0]); print("sample tags:", [r[-1] for r in rows[1:4]])
    pend = [r for r in rows if "Path-Seller" in r[-1]][:1]; print("hand-raise row tags:", pend[0][-1] if pend else None)
    imp = root / "test" / "lofty-in.csv"
    imp.write_text("First Name,Last Name,Email,Phone,Tags,Home Purchase Date\nLofty,Person,lp@example.com,7345550000,\"SOI, Tier-B, Homeowner, Path-Investor, Investor-Aspiring, Timeline-6-12, Golf buddy\",06/01/2015\n")
    pg.click("[data-act=import][data-kind=soi] >> nth=0"); pg.set_input_files("#csvf", str(imp)); pg.wait_for_timeout(300)
    pg.uncheck("#dropsample"); pg.click("#doimp"); pg.wait_for_timeout(300)
    st = pg.evaluate("JSON.parse(localStorage.getItem('porchside-v1'))")
    lp = [x for x in st["contacts"] if x["first"] == "Lofty"][0]
    print("imported from Lofty:", {k: lp.get(k) for k in ["tier", "homeowner", "paths", "stages", "timeline", "tags", "purchaseDate", "handoff"]})
    pg.goto(url + "#/plans/insider"); pg.wait_for_timeout(300); pg.screenshot(path=str(out / "f-insider.png"))
    pg.set_viewport_size({"width": 390, "height": 844}); pg.goto(url + "#/today"); pg.wait_for_timeout(400); pg.screenshot(path=str(out / "f-mobile.png"), full_page=False)
    b.close()
print("\n".join(errs) if errs else "no page errors")
