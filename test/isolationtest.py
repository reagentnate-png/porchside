"""A new account must start empty: nothing from the browser, another account, or that account's Lofty link."""
import pathlib, json
from playwright.sync_api import sync_playwright
root = pathlib.Path(__file__).resolve().parent.parent
url = (root/"test"/"cloud-index.html").as_uri(); fake = (root/"test"/"fake-neon.js").read_text()
errs = []
with sync_playwright() as p:
    b = p.chromium.launch(executable_path="/usr/bin/google-chrome", args=["--no-sandbox"])
    ctx = b.new_context(viewport={"width": 1300, "height": 860})
    ctx.route("**/neon-js@*/**", lambda r: r.fulfill(body=fake, content_type="application/javascript", headers={"Access-Control-Allow-Origin": "*"}))
    pg = ctx.new_page(); pg.on("pageerror", lambda e: errs.append(str(e)))
    pg.goto(url + "#signin"); pg.wait_for_timeout(400)
    # The founder's account and browser: real contacts in the cloud, the browser copy, an old-style Lofty link
    pg.evaluate("""() => {
      const ws = { v: 1, sample: false, settings: { agent: 'Founder', home: { label: 'Office', lat: 42.3087, lng: -83.4822 } }, contacts: [{id:'c1',first:'Private',last:'Person',tier:'1st',email:'private@person.com'}], expireds: [], deals: [], plans: [], enroll: [], acts: [], events: [] };
      const db = { users: { nate: { id: 'nate', email: 'nate@example.com', password: 'founder-pass', verified: true, user_metadata: { displayName: 'Founder' } } },
        profiles: { nate: { id: 'nate', email: 'nate@example.com', name: 'Founder', plan: 'founder', is_admin: true, trial_ends_at: new Date().toISOString(), created_at: new Date().toISOString() } },
        workspaces: { nate: { user_id: 'nate', data: ws, updated_at: new Date().toISOString() } } };
      localStorage.setItem('__fakedb', JSON.stringify(db));
      localStorage.setItem('porchside-v1', JSON.stringify(ws)); localStorage.setItem('porchside-v1-owner', 'nate');
      localStorage.setItem('porchside-relay', JSON.stringify({ url: 'https://founders-relay.example', pw: 'founder-relay-secret' }));
    }""")
    pg.reload(); pg.wait_for_timeout(600)
    pg.fill("#authf input[name=email]", "nate@example.com"); pg.fill("#authf input[name=password]", "founder-pass"); pg.click("#authf button"); pg.wait_for_timeout(2000)
    pg.goto(url + "#/settings"); pg.wait_for_timeout(600)
    print("founder sees own Lofty link:", "Connected" in pg.inner_text("#lofty-connect"), "| contacts:", pg.evaluate("porchside.state.contacts.length"))
    pg.click("[data-act=sign-out]"); pg.wait_for_timeout(900)
    pg.goto(url + "#signin"); pg.wait_for_timeout(500)
    left = pg.evaluate("Object.keys(localStorage).filter(k => k.startsWith('porchside'))")
    print("browser keys after founder signs out:", left, "| relay secret still in browser:", "founder-relay-secret" in json.dumps(pg.evaluate("Object.assign({}, localStorage)")))
    # A new agent signs up on the same browser
    pg.goto(url + "#signup"); pg.wait_for_timeout(500)
    pg.fill("#authf input[name=name]", "New Agent"); pg.fill("#authf input[name=email]", "new@example.com"); pg.fill("#authf input[name=password]", "new-agent-pass"); pg.click("#authf button"); pg.wait_for_timeout(600)
    pg.fill("#authf input[name=code]", "123456"); pg.click("#authf button"); pg.wait_for_timeout(2500)
    st = pg.evaluate("porchside.state")
    dump = json.dumps(st)
    print("new agent contacts:", len(st["contacts"]), "| expireds:", len(st["expireds"]), "| deals:", len(st["deals"]), "| activity:", len(st["acts"]), "| plans (templates):", len(st["plans"]))
    print("anything of the founder's in the new workspace:", any(w in dump for w in ["Private", "private@person.com", "Founder", "founders-relay", "42.3087", "Nate", "Canton"]))
    print("new agent name:", st["settings"]["agent"], "| office:", st["settings"]["home"])
    pg.goto(url + "#/settings"); pg.wait_for_timeout(600)
    card = pg.inner_text("#lofty-connect"); print("new agent's Lofty card connected:", "Connected" in card, "| relay box:", repr(pg.input_value("#lr-url")))
    db = pg.evaluate("JSON.parse(localStorage.getItem('__fakedb'))")
    print("founder's cloud data untouched:", [c["first"] for c in db["workspaces"]["nate"]["data"]["contacts"]], "| new agent row:", len([w for k, w in db["workspaces"].items() if k != "nate"][0]["data"]["contacts"]))
    print("ERRORS:", errs or "none")
