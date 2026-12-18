"""Mock the relay and check that Lofty events land on the right people."""
import pathlib, json
from playwright.sync_api import sync_playwright
root = pathlib.Path(__file__).resolve().parent.parent
url = (root / "test" / "local-index.html").as_uri(); out = root / "test" / "shots"
errs = []; deleted = []; setup_calls = []; hist_calls = []
with sync_playwright() as p:
    b = p.chromium.launch(executable_path="/usr/bin/google-chrome", args=["--no-sandbox"])
    pg = b.new_page(viewport={"width": 1400, "height": 900})
    pg.on("pageerror", lambda e: errs.append(str(e)))
    pg.goto(url + "#/today"); pg.wait_for_timeout(500)
    st = pg.evaluate("JSON.parse(localStorage.getItem('porchside-v1'))")
    withmail = [c for c in st["contacts"] if c.get("email")][0]
    withphone = [c for c in st["contacts"] if c.get("phone") and not c.get("email")][0]
    now = 1797616000000
    events = [
      {"id":"h1-1-0","kind":"site","listId":3,"leadId":111,"at":now,"lead":{"first":"X","last":"Y","emails":[withmail["email"].upper()],"phones":[]},"activities":[{"type":"Favorite","text":"Favorite","address":"123 Elm St, Canton","price":349900,"created":now}],"_path":"events/1.json"},
      {"id":"h2-2-0","kind":"site","listId":3,"leadId":222,"at":now,"lead":{"first":"Q","last":"Z","emails":[],"phones":["+1 "+withphone["phone"]]},"activities":[{"type":"Request","text":"Home valuation request","address":"55 Oak Ct","created":now}],"_path":"events/2.json"},
      {"id":"h3-3-0","kind":"call","listId":6,"leadId":111,"at":now,"lead":{},"activities":[{"outcome":"Connected"}],"_path":"events/3.json"},
      {"id":"h4-4-0","kind":"site","listId":3,"leadId":333,"at":now,"lead":{"first":"Nobody","last":"Known","emails":["no@x.com"]},"activities":[{"type":"Search","text":"Canton 3 bed"}],"_path":"events/4.json"},
      {"id":"h5-5-0","kind":"lead","listId":2,"action":"createdLead","leadId":444,"at":now,"lead":{"first":"Brand","last":"New","emails":["brand@new.com"],"phones":["7345551212"]},"_path":"events/5.json"},
      {"id":"h6-6-0","kind":"pipeline","listId":12,"leadId":222,"at":now,"change":{"oldstage":"New","newstage":"Nurture"},"lead":{},"_path":"events/6.json"},
    ]
    served = {"n":0}
    def handle(route):
        req = route.request; path = req.url.split(".app")[1]
        assert req.headers.get("authorization") == "Bearer correct-horse-battery", req.headers
        if path == "/api/setup" and req.method == "POST":
            setup_calls.append(1); return route.fulfill(status=200, headers={"Access-Control-Allow-Origin":"*"}, json={"callback":"x","created":[{"listId":i} for i in [2,3,6,7,8,11,12]],"removed":0,"errors":[]})
        if path == "/api/events" and req.method == "GET":
            served["n"] += 1; evs = events if served["n"] == 1 else events[:1]  # resend one to test dedupe
            return route.fulfill(status=200, headers={"Access-Control-Allow-Origin":"*"}, json={"events": evs, "more": False})
        if path == "/api/events" and req.method == "POST":
            deleted.extend(json.loads(req.post_data)["paths"]); return route.fulfill(status=200, headers={"Access-Control-Allow-Origin":"*"}, json={"deleted":1})
        if path.startswith("/api/history"):
            hist_calls.append(path)
            items = [
              {"id": "h1", "leadId": "111", "event": "Sent Email", "type": "Auto", "direction": "Outbound", "time": "2026-11-19T01:30:13GMT"},
              {"id": "h2", "leadId": "111", "event": "Opened Email", "type": "Manual", "direction": "Outbound", "time": "2026-11-19T03:00:00GMT"},
              {"id": "h3", "leadId": "111", "event": "Sent Email", "type": "Manual", "direction": "Inbound", "time": "2026-12-01T15:00:00GMT"},
              {"id": "h4", "leadId": "555", "event": "Text", "type": "Auto", "direction": "Outbound", "time": "2026-12-02T15:00:00GMT"},
              {"id": "h5", "leadId": "777", "event": "Sent Email", "type": "Auto", "direction": "Outbound", "time": "2026-12-03T15:00:00GMT"},
              {"id": "h6", "leadId": "111", "event": "Call", "type": "Logged", "direction": "Outbound", "outcome": "Talked", "time": "2026-12-04T15:00:00GMT"},
            ] if len(hist_calls) == 1 else []
            return route.fulfill(status=200, headers={"Access-Control-Allow-Origin":"*"}, json={"items": items, "hasMore": False, "nextCursor": None})
        if path.startswith("/api/leads"):
            ids = path.split("ids=")[1].split(",")
            leads = [{"id": "555", "first": "Q", "last": "Z", "emails": [], "phones": [withphone["phone"]]} if i == "555" else {"id": i, "first": "Stranger", "last": "Lead", "emails": ["nobody@x.com"], "phones": []} for i in ids]
            return route.fulfill(status=200, headers={"Access-Control-Allow-Origin":"*"}, json={"leads": leads})
        if req.method == "OPTIONS": return route.fulfill(status=204, headers={"Access-Control-Allow-Origin":"*","Access-Control-Allow-Headers":"Authorization, Content-Type","Access-Control-Allow-Methods":"GET, POST, OPTIONS"})
        route.fulfill(status=404, json={})
    pg.route("https://porchside-relay.vercel.app/**", handle)
    # pause the two people Lofty will report on: their Lofty activity should wake them
    pg.evaluate("(ids) => { porchside.state.contacts.filter(c => ids.includes(c.id)).forEach(c => c.paused = { since: '2026-11-01', reason: 'Accounts inactive' }); porchside.save(); }", [withmail["id"], withphone["id"]])
    pg.goto(url + "#/settings"); pg.wait_for_timeout(500)
    pg.locator("#lofty-connect").scroll_into_view_if_needed(); pg.screenshot(path=str(out/"l-settings.png"))
    pg.fill("#lr-url", "https://porchside-relay.vercel.app"); pg.fill("#lr-pw", "correct-horse-battery"); pg.click("[data-act=lr-connect]"); pg.wait_for_timeout(1500)
    print("setup calls:", len(setup_calls), "| card says:", pg.inner_text("#lofty-connect")[:160].replace("\n"," | "))
    st = pg.evaluate("JSON.parse(localStorage.getItem('porchside-v1'))")
    acts = [a for a in st["acts"] if a.get("src") == "lofty"]
    print("lofty acts filed:", [(a["kind"], a["outcome"], a["note"][:40], next(c["first"]+" "+c["last"] for c in st["contacts"] if c["id"]==a["tid"])) for a in acts])
    print("email match:", withmail["first"], withmail["last"], "| phone match:", withphone["first"], withphone["last"])
    print("deleted on relay:", deleted)
    print("loftyIds set:", [(c["first"], c["loftyId"]) for c in st["contacts"] if c.get("loftyId")])
    print("woken by Lofty:", [x["id"] in (withmail["id"], withphone["id"]) and "paused" not in x for x in st["contacts"] if x["id"] in (withmail["id"], withphone["id"])], "| wakes:", [w["why"][:40] for w in st.get("wakes", [])])
    print("feed:", [(x["name"], x["kind"], x["matched"]) for x in st["loftyFeed"]], "| new:", [x["name"] for x in st["loftyNew"]])
    # second pull: dedupe
    pg.click("[data-act=lr-pull]"); pg.wait_for_timeout(1000)
    st2 = pg.evaluate("JSON.parse(localStorage.getItem('porchside-v1'))")
    print("after re-sent event, lofty acts:", len([a for a in st2["acts"] if a.get("src")=="lofty"]), "(should equal", len(acts), ")")
    pg.goto(url + "#/today"); pg.wait_for_timeout(600)
    pg.locator("#from-lofty").scroll_into_view_if_needed(); pg.screenshot(path=str(out/"l-today.png"))
    print("today from-lofty rows:", pg.locator("#from-lofty + ul li").count())
    pg.click("[data-act=lr-add]"); pg.wait_for_timeout(400); pg.keyboard.press("Escape")
    pg.click("[data-act=lr-match] >> nth=0"); pg.wait_for_timeout(200); pg.fill("#lr-q", withmail["first"][:4]); pg.wait_for_timeout(200)
    pg.screenshot(path=str(out/"l-match.png")); pg.click("[data-pick] >> nth=0"); pg.wait_for_timeout(300)
    st3 = pg.evaluate("JSON.parse(localStorage.getItem('porchside-v1'))")
    print("added from lofty:", [(c["first"], c["last"], c["tier"], c["source"]) for c in st3["contacts"] if c.get("source")=="Lofty"])
    print("unmatched left:", len([x for x in st3["loftyFeed"] if not x["matched"] and not x.get("done")]))
    print("relay creds kept out of backup:", "correct-horse" not in json.dumps(st3))
    hist = [a for a in st3["acts"] if a.get("lcid")]
    print("Lofty history acts:", sorted((a["lcid"], a["kind"], a["outcome"], a["note"]) for a in hist))
    who = {c["id"]: c["first"] + " " + c["last"] for c in st3["contacts"]}
    print("history went to:", sorted(set(who[a["tid"]] for a in hist)), "| expected:", sorted({withmail["first"] + " " + withmail["last"], withphone["first"] + " " + withphone["last"]}))
    print("stranger lead left out:", not any(a["lcid"] == "h5" for a in hist), "| old webhook comm touches gone:", not any(a.get("src") == "lofty" and a["kind"] in ("call", "email", "text") and not a.get("lcid") for a in st3["acts"]))
    pg.goto(url + "#/soi"); pg.wait_for_timeout(400)
    print("touches for email contact (logged here / Lofty):", pg.evaluate("(id) => { const c = porchside.state.contacts.find(x => x.id === id); const from = new Date(Date.now() - 365*864e5).toISOString().slice(0,10); const a = porchside.state.acts.filter(x => x.type==='contact' && x.tid===id && x.at > from && !['lopen','lsave','lsearch','lview','lrequest','lappt','lstage','paused','resumed'].includes(x.kind)); return [a.filter(x=>x.src!=='lofty').length, a.filter(x=>x.src==='lofty').length]; }", withmail["id"]))
    print("ERRORS:", errs or "none")
