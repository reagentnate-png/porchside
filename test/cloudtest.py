import pathlib, json
from playwright.sync_api import sync_playwright
root = pathlib.Path(__file__).resolve().parent.parent; out = root/"test"/"shots"
url = (root/"test"/"cloud-index.html").as_uri(); fake = (root/"test"/"fake-neon.js").read_text()
errs = []
with sync_playwright() as p:
    b = p.chromium.launch(executable_path="/usr/bin/google-chrome", args=["--no-sandbox"])
    ctx = b.new_context(viewport={"width": 1300, "height": 860})
    ctx.route("**/neon-js@*/**", lambda r: r.fulfill(body=fake, content_type="application/javascript", headers={"Access-Control-Allow-Origin": "*"}))
    pg = ctx.new_page(); pg.on("pageerror", lambda e: errs.append(str(e)))
    # 1. this browser already has real (non-sample) local data, like Nate's
    pg.goto(url + "#signup"); pg.wait_for_timeout(600)
    pg.evaluate("""() => { const s = JSON.parse(localStorage.getItem('porchside-v1') || 'null'); }""")
    pg.screenshot(path=str(out/"c-signup.png"))
    print("signup heading:", pg.inner_text("#auth h1"))
    # seed local data: 3 real contacts
    pg.evaluate("""() => { localStorage.setItem('porchside-v1', JSON.stringify({v:1, sample:false, settings:{}, contacts:[{id:'a',first:'Ann',last:'Lee',tier:'1st'},{id:'b',first:'Bo',last:'Ray',tier:'2nd'},{id:'c',first:'Cy',last:'Fox',tier:'3rd+'}], expireds:[], deals:[], plans:[], enroll:[], acts:[], events:[]})); }""")
    pg.reload(); pg.wait_for_timeout(500)
    pg.fill("#authf input[name=name]", "Nate Richards"); pg.fill("#authf input[name=email]", "bad"); pg.fill("#authf input[name=password]", "short1")
    pg.click("#authf button"); pg.wait_for_timeout(200); print("bad email msg:", pg.inner_text("#autherr"))
    pg.fill("#authf input[name=email]", "test-agent@example.com"); pg.click("#authf button"); pg.wait_for_timeout(200); print("short pw msg:", pg.inner_text("#autherr"))
    pg.fill("#authf input[name=password]", "a-good-test-phrase"); pg.click("#authf button"); pg.wait_for_timeout(600); pg.fill("#authf input[name=code]", "123456"); pg.click("#authf button"); pg.wait_for_timeout(3500)
    print("after signup url:", pg.url.split('#')[1], "| auth overlay:", pg.locator("#auth").count())
    db = pg.evaluate("JSON.parse(localStorage.getItem('__fakedb'))")
    ws = list(db["workspaces"].values())
    print("cloud workspace contacts:", [c["first"] for c in ws[0]["data"]["contacts"]] if ws else None)
    print("account bar:", pg.inner_text(".rail-foot").replace("\n", " | "))
    pg.screenshot(path=str(out/"c-app.png"))
    # 2. edit syncs
    pg.goto(url + "#/soi"); pg.wait_for_timeout(500); pg.evaluate("() => { porchside.state.contacts[0].first = 'Annie'; porchside.save(); }"); pg.wait_for_timeout(3200)
    db = pg.evaluate("JSON.parse(localStorage.getItem('__fakedb'))"); print("synced edit:", list(db["workspaces"].values())[0]["data"]["contacts"][0]["first"])
    # 3. sign out, sign in on a 'new device' (clear porchside local data, keep fake server)
    pg.click("[data-act=sign-out]"); pg.wait_for_timeout(1200); print("after sign out at:", pg.url.split('/')[-2:])
    pg.goto(url + "#signin"); pg.wait_for_timeout(600)
    print("local data gone after sign out:", pg.evaluate("localStorage.getItem('porchside-v1')") is None)
    pg.fill("#authf input[name=email]", "test-agent@example.com"); pg.fill("#authf input[name=password]", "wrong-password"); pg.click("#authf button"); pg.wait_for_timeout(300); print("wrong pw:", pg.inner_text("#autherr"))
    pg.fill("#authf input[name=password]", "a-good-test-phrase"); pg.click("#authf button"); pg.wait_for_timeout(1500)
    print("restored contacts on sign in:", pg.evaluate("porchside.state.contacts.map(c=>c.first)"))
    # 4. a second agent can't see the first's data and starts empty
    pg.click("[data-act=sign-out]"); pg.wait_for_timeout(1000)
    pg.goto(url + "#signup"); pg.wait_for_timeout(500)
    pg.evaluate("window.__trialDays = 0")
    pg.fill("#authf input[name=name]", "Other Agent"); pg.fill("#authf input[name=email]", "other@example.com"); pg.fill("#authf input[name=password]", "another-phrase-1"); pg.click("#authf button"); pg.wait_for_timeout(600); pg.fill("#authf input[name=code]", "123456"); pg.click("#authf button"); pg.wait_for_timeout(2000)
    print("expired trial shows:", pg.inner_text("#auth h1") if pg.locator("#auth").count() else "no paywall")
    pg.screenshot(path=str(out/"c-paywall.png"))
    db = pg.evaluate("JSON.parse(localStorage.getItem('__fakedb'))")
    print("workspaces:", {db['users'][k]['email']: len(v['data']['contacts']) for k, v in db['workspaces'].items()})
    print("profiles:", {db['users'][k]['email']: v['plan'] for k, v in db['profiles'].items()})
    print("ERRORS:", errs or "none")
