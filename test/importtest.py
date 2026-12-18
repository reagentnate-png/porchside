"""Import contacts from Lofty: people and their latest note only."""
import pathlib, json
from playwright.sync_api import sync_playwright
root = pathlib.Path(__file__).resolve().parent.parent; out = root/"test"/"shots"
url = (root/"test"/"local-index.html").as_uri()
errs = []
with sync_playwright() as p:
    b = p.chromium.launch(executable_path="/usr/bin/google-chrome", args=["--no-sandbox"])
    pg = b.new_page(viewport={"width": 1400, "height": 900}); pg.on("pageerror", lambda e: errs.append(str(e)))
    pg.goto(url + "#/today"); pg.wait_for_timeout(600)
    st = pg.evaluate("porchside.state"); existing = [c for c in st["contacts"] if c.get("tier") == "1st"][0]
    n_before = len(st["contacts"]); acts_before = len(st["acts"])
    H = {"Access-Control-Allow-Origin": "*"}
    def handle(route):
        req = route.request; path = req.url.split(".app")[1]
        if req.method == "OPTIONS": return route.fulfill(status=204, headers={**H, "Access-Control-Allow-Headers": "Authorization, Content-Type", "Access-Control-Allow-Methods": "GET, POST, OPTIONS"})
        if path.startswith("/api/setup"): return route.fulfill(status=200, headers=H, json={"created": [{"listId": 2}], "errors": []})
        if path.startswith("/api/events"): return route.fulfill(status=200, headers=H, json={"events": [], "more": False})
        if path.startswith("/api/history"):
            return route.fulfill(status=200, headers=H, json={"items": [{"id": "x1", "leadId": "900", "event": "Sent Email", "type": "Auto", "direction": "Outbound", "time": "2026-12-01T10:00:00GMT"}], "hasMore": False})
        if path.startswith("/api/contacts"):
            return route.fulfill(status=200, headers=H, json={"total": 2, "leads": [
                {"id": "100", "first": existing["first"], "last": existing["last"], "emails": ["match@example.com"], "phones": [], "source": "Sphere", "stage": "", "tags": []},
                {"id": "200", "first": "Nina", "last": "Newperson", "emails": ["nina@example.com"], "phones": ["7345550100"], "source": "Website", "stage": "", "tags": []}]})
        if path.startswith("/api/leads"):
            return route.fulfill(status=200, headers=H, json={"leads": [{"id": "900", "first": "Hist", "last": "Only", "emails": ["hist@example.com"], "phones": []}]})
        if path.startswith("/api/notes"):
            ids = path.split("ids=")[1].split(",")
            notes = {"100": {"leadId": "100", "text": "Wants to sell in spring, waiting on kids' school year.", "at": 1765000000000, "by": "Nate"}, "900": {"leadId": "900", "text": "Met at open house on Elm.", "at": 1764000000000, "by": "Nate"}}
            return route.fulfill(status=200, headers=H, json={"notes": [notes.get(i, {"leadId": i, "text": ""}) for i in ids]})
        route.fulfill(status=404, json={})
    pg.route("https://porchside-relay.vercel.app/**", handle)
    pg.goto(url + "#/settings"); pg.wait_for_timeout(500)
    pg.fill("#lr-url", "https://porchside-relay.vercel.app"); pg.fill("#lr-pw", "correct-horse-battery"); pg.click("[data-act=lr-connect]"); pg.wait_for_timeout(1500)
    pg.click("[data-act=lr-import]"); pg.wait_for_timeout(1500)
    print("preview:", pg.inner_text("#modal").replace("\n", " ")[:420])
    pg.screenshot(path=str(out/"import-preview.png"))
    pg.click("#modal [data-y]"); pg.wait_for_timeout(1500)
    print("done:", pg.inner_text("#modal").replace("\n", " ")[:300])
    st = pg.evaluate("porchside.state")
    m = [c for c in st["contacts"] if c["id"] == existing["id"]][0]
    new = [c for c in st["contacts"] if c.get("source") == "Lofty"]
    print("matched contact:", m["first"], m["last"], "| loftyId:", m.get("loftyId"), "| email filled:", m.get("email"), "| note:", (m.get("loftyNote") or {}).get("text"))
    print("new contacts:", [(c["first"], c["last"], c["tier"] or "no tier", c.get("email"), (c.get("loftyNote") or {}).get("text")) for c in new])
    print("contacts added:", len(st["contacts"]) - n_before, "| history touches added for untiered people:", len([a for a in st["acts"] if a.get("lcid") == "x1"]))
    pg.click("#modal [data-go]"); pg.wait_for_timeout(500)
    print("From Lofty filter rows:", pg.locator("#soitable tbody tr").count())
    pg.click("[data-act=soi-tier][data-t=all]"); pg.wait_for_timeout(300)
    pg.wait_for_timeout(400); pg.locator(f"#soitable tbody tr:has-text('{existing['last']}')").first.click(); pg.wait_for_timeout(300)
    print("card shows Lofty note:", "Latest note in Lofty" in pg.inner_text("#drawer"), "| talking points use it:", "Latest Lofty note" in pg.inner_text("#drawer"))
    pg.screenshot(path=str(out/"import-card.png"))
    print("ERRORS:", errs or "none")
