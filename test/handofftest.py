"""Send a hand-raise to Lofty through a mocked relay, then watch the follow-up."""
import pathlib, json
from playwright.sync_api import sync_playwright
root = pathlib.Path(__file__).resolve().parent.parent
url = (root / "test" / "local-index.html").as_uri(); out = root / "test" / "shots"
errs = []; sent = []; task_state = {"done": False}
H = {"Access-Control-Allow-Origin": "*"}
with sync_playwright() as p:
    b = p.chromium.launch(executable_path="/usr/bin/google-chrome", args=["--no-sandbox"])
    pg = b.new_page(viewport={"width": 1400, "height": 900}); pg.on("pageerror", lambda e: errs.append(str(e)))
    def handle(route):
        req = route.request; path = req.url.split(".app")[1]
        if req.method == "OPTIONS": return route.fulfill(status=204, headers={**H, "Access-Control-Allow-Headers": "Authorization, Content-Type", "Access-Control-Allow-Methods": "GET, POST, OPTIONS"})
        if path.startswith("/api/setup"): return route.fulfill(status=200, headers=H, json={"callback": "x", "created": [], "removed": 0, "errors": []})
        if path.startswith("/api/events"): return route.fulfill(status=200, headers=H, json={"events": [], "more": False, "deleted": 0})
        if path.startswith("/api/history"): return route.fulfill(status=200, headers=H, json={"items": [], "hasMore": False, "nextCursor": None})
        if path.startswith("/api/leads"): return route.fulfill(status=200, headers=H, json={"leads": []})
        if path.startswith("/api/handoff") and req.method == "POST":
            body = json.loads(req.post_data); sent.append(body)
            if body.get("dry"): return route.fulfill(status=200, headers=H, json={"dry": True, "lead": None, "wouldCreate": True})
            return route.fulfill(status=200, headers=H, json={"leadId": "651095960136641", "created": True, "noteAdded": True, "taskId": "900", "steps": ["Created the lead in Lofty", "Set a follow-up task"]})
        if path.startswith("/api/handoff?tasks"): return route.fulfill(status=200, headers=H, json={"tasks": [{"id": "900", "done": task_state["done"]}]})
        route.fulfill(status=404, headers=H, json={})
    pg.route("https://porchside-relay.vercel.app/**", handle)
    pg.goto(url + "#/settings"); pg.wait_for_timeout(500)
    pg.fill("#lr-url", "https://porchside-relay.vercel.app"); pg.fill("#lr-pw", "correct-horse-battery"); pg.click("[data-act=lr-connect]"); pg.wait_for_timeout(1200)
    # a pending hand-raise with a phone
    cid = pg.evaluate("""() => { const S = porchside.state; const c = S.contacts.find(c => c.tier === '1st' && c.phone);
      c.paths = ['seller', 'buyer']; c.path = 'seller'; c.timeline = '0-3'; c.stages = ['Seller-Ready', 'Buyer-Active']; c.stage = 'Seller-Ready'; c.handoff = 'pending'; c.handoffAt = '2026-12-23';
      S.acts = S.acts.filter(a => !(a.tid === c.id && a.at >= '2026-10-01'));
      S.acts.unshift({ id: 'hr1', at: '2026-12-23', ts: Date.now(), type: 'contact', tid: c.id, kind: 'handraise', outcome: 'seller', note: 'Seller + Buyer · 0–3 months · Wants to move closer to work' });
      porchside.save(); return c.id; }""")
    pg.goto(url + "#/today"); pg.wait_for_timeout(600)
    row = pg.locator(f"#handoffs + ul li:has([data-id='{cid}'])").first
    print("Today row buttons:", row.locator(".row-act").inner_text().replace("\n", " | "))
    row.locator("[data-act=send-lofty]").click(); pg.wait_for_timeout(800)
    pg.screenshot(path=str(out / "handoff-preview.png"), full_page=True)
    print("preview:", pg.inner_text("#modal").replace("\n", " | ")[:700])
    pg.click("#modal [data-y]"); pg.wait_for_timeout(800)
    real = [s for s in sent if not s.get("dry")][0]
    print("sent tags:", real["tags"], "| types:", real["leadTypes"], "| sell/buy:", real["sellingTimeFrame"], real["buyingTimeFrame"])
    print("task:", real["task"])
    c = pg.evaluate("id => porchside.state.contacts.find(c => c.id === id)", cid)
    print("state:", {k: c.get(k) for k in ["handoff", "handoffSent", "handoffDue", "loftyId", "loftyTaskId"]}, "| toast:", pg.inner_text("#toast"))
    print("still in hand-off list:", pg.locator("#handoffs").count(), "| slipping section:", pg.locator("#slipping").count())
    # time passes: the task was due yesterday and nobody followed up
    pg.evaluate("id => { const c = porchside.state.contacts.find(c => c.id === id); c.handoffSent = '2026-12-20'; c.handoffDue = '2026-12-20'; porchside.save(); }", cid)
    pg.goto(url + "#/today"); pg.wait_for_timeout(600)
    print("state check:", pg.evaluate("id => porchside.handoffState(id)", cid), pg.evaluate("id => { const c = porchside.state.contacts.find(c => c.id === id); return [c.handoff, c.handoffSent, c.handoffDue, c.timeline, porchside.state.acts.filter(a => a.tid === id).map(a => [a.at, a.kind, a.outcome])]; }", cid))
    print("slipping:", pg.inner_text("#slipping + ul").replace("\n", " | ")[:300] if pg.locator("#slipping").count() else None)
    pg.screenshot(path=str(out / "handoff-slipping.png"))
    # an automated Lofty email doesn't count for a hot lead
    pg.evaluate("id => { porchside.state.acts.unshift({ id: 'e1', at: '2026-12-22', ts: 1, type: 'contact', tid: id, kind: 'email', outcome: 'sent', note: 'Email from Lofty (automated)', src: 'lofty' }); porchside.save(); }", cid)
    pg.goto(url + "#/today"); pg.reload(); pg.wait_for_timeout(500)
    print("after automated email, still slipping:", pg.locator(f"#slipping + ul [data-id='{cid}']").count() > 0)
    # Lofty says the task is done
    task_state["done"] = True
    pg.goto(url + "#/settings"); pg.wait_for_timeout(400); pg.click("[data-act=lr-pull]"); pg.wait_for_timeout(1200)
    c = pg.evaluate("id => porchside.state.contacts.find(c => c.id === id)", cid)
    pg.goto(url + "#/today"); pg.reload(); pg.wait_for_timeout(500)
    print("task done:", c.get("handoffTaskDone"), "| still slipping:", pg.locator(f"#slipping + ul [data-id='{cid}']").count())
    # goes quiet: last touch long ago
    pg.evaluate("id => { const c = porchside.state.contacts.find(c => c.id === id); c.handoffSent = '2026-11-01'; c.handoffDue = '2026-11-01'; porchside.state.acts = porchside.state.acts.filter(a => a.id !== 'e1'); porchside.state.acts.unshift({ id: 'c1', at: '2026-11-03', ts: 1, type: 'contact', tid: id, kind: 'call', outcome: 'conv', note: 'Talked', src: 'lofty' }); porchside.save(); }", cid)
    pg.goto(url + "#/today"); pg.reload(); pg.wait_for_timeout(500)
    print("quiet:", pg.locator(f"#slipping + ul li:has([data-id='{cid}']) .row-s").inner_text() if pg.locator("#slipping").count() else None)
    # card status
    pg.locator(f"#slipping + ul .namelink[data-id='{cid}']").click(); pg.wait_for_timeout(300)
    print("card:", pg.locator("#drawer .callout").first.inner_text().replace("\n", " | ")[:300])
    # snooze clears it
    pg.keyboard.press("Escape"); pg.locator(f"#slipping + ul [data-act=ho-snooze][data-id='{cid}']").click(); pg.wait_for_timeout(400)
    print("after snooze, still listed:", pg.locator(f"#slipping + ul [data-id='{cid}']").count())
    # manual "I did it in Lofty" also gets watched
    c2 = pg.evaluate("""() => { const S = porchside.state; const c = S.contacts.find(c => c.tier === '2nd'); c.paths = ['buyer']; c.path = 'buyer'; c.timeline = '3-6'; c.handoff = 'pending'; c.handoffAt = '2026-12-23'; porchside.save(); return c.id; }""")
    pg.goto(url + "#/today"); pg.reload(); pg.wait_for_timeout(500)
    pg.locator(f"#handoffs + ul [data-act=handoff-done][data-id='{c2}']").click(); pg.wait_for_timeout(400)
    c = pg.evaluate("id => porchside.state.contacts.find(c => c.id === id)", c2)
    print("manual:", c.get("handoff"), c.get("handoffDue"))
    b.close()
print("ERRORS:", errs or "none")
