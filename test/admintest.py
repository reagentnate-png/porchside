"""Sign-up with an emailed code, then the admin portal (against the Neon stand-in)."""
import pathlib, json
from playwright.sync_api import sync_playwright
root = pathlib.Path(__file__).resolve().parent.parent; out = root/"test"/"shots"
url = (root/"test"/"cloud-index.html").as_uri(); fake = (root/"test"/"fake-neon.js").read_text()
errs = []
def signup(pg, name, email, pw, code="123456"):
    pg.goto(url + "#signup"); pg.wait_for_timeout(500)
    pg.fill("#authf input[name=name]", name); pg.fill("#authf input[name=email]", email); pg.fill("#authf input[name=password]", pw); pg.click("#authf button"); pg.wait_for_timeout(500)
    h = pg.inner_text("#auth h1"); pg.fill("#authf input[name=code]", "000000"); pg.click("#authf button"); pg.wait_for_timeout(300)
    bad = pg.inner_text("#autherr"); pg.fill("#authf input[name=code]", code); pg.click("#authf button"); pg.wait_for_timeout(2500)
    return h, bad
with sync_playwright() as p:
    b = p.chromium.launch(executable_path="/usr/bin/google-chrome", args=["--no-sandbox"])
    ctx = b.new_context(viewport={"width": 1300, "height": 860})
    ctx.route("**/neon-js@*/**", lambda r: r.fulfill(body=fake, content_type="application/javascript", headers={"Access-Control-Allow-Origin": "*"}))
    pg = ctx.new_page(); pg.on("pageerror", lambda e: errs.append(str(e)))
    h, bad = signup(pg, "Agent Two", "two@example.com", "agent-two-pass")
    print("after sign-up:", h, "| wrong code:", bad, "| in app:", pg.locator("#auth").count() == 0)
    print("agent two sees admin switch:", pg.locator(".modesw").count(), "| #/admin goes to:", (pg.goto(url + "#/admin"), pg.wait_for_timeout(1200), pg.evaluate("location.hash"))[2])
    pg.click("[data-act=sign-out]"); pg.wait_for_timeout(800); pg.goto(url + "#signin"); pg.wait_for_timeout(400)
    # the founder: an existing, verified admin
    pg.evaluate("""() => { const db = JSON.parse(localStorage.getItem('__fakedb')); db.users['nate'] = { id: 'nate', email: 'nate@example.com', password: 'founder-pass', verified: true, user_metadata: { displayName: 'Nathaniel Richards' } }; db.profiles['nate'] = { id: 'nate', email: 'nate@example.com', name: 'Nathaniel Richards', plan: 'founder', is_admin: true, trial_ends_at: new Date().toISOString(), created_at: new Date().toISOString() }; db.workspaces['nate'] = { user_id: 'nate', data: { v: 1, sample: false, settings: {}, contacts: [{id:'x',first:'A',last:'B',tier:'1st'}], expireds: [], deals: [], plans: [], enroll: [], acts: [], events: [] }, updated_at: new Date().toISOString() }; for (const k in db.profiles) if (!db.profiles[k].created_at) db.profiles[k].created_at = new Date().toISOString(); localStorage.setItem('__fakedb', JSON.stringify(db)); localStorage.removeItem('porchside-v1'); }""")
    pg.reload(); pg.wait_for_timeout(600)
    pg.fill("#authf input[name=email]", "nate@example.com"); pg.fill("#authf input[name=password]", "founder-pass"); pg.click("#authf button"); pg.wait_for_timeout(2000)
    print("founder bar:", pg.inner_text(".rail-foot").replace("\n", " | "), "| auth:", pg.inner_text("#auth")[:200] if pg.locator("#auth").count() else "none", "| errs:", errs)
    pg.click(".modesw a[href='#/admin']"); pg.wait_for_timeout(1500)
    print("admin heading:", pg.inner_text("#main h1"), "| rows:", pg.locator(".adm-tbl tbody tr").count(), "| switch on:", pg.inner_text(".modesw a.on"))
    pg.screenshot(path=str(out/"admin.png"))
    pg.click("[data-act=adm-extend]"); pg.wait_for_timeout(800)
    pg.select_option("select[data-adm-plan]:not([disabled])", "yearly"); pg.wait_for_timeout(300); pg.click("#modal [data-y]"); pg.wait_for_timeout(1000)
    db = pg.evaluate("JSON.parse(localStorage.getItem('__fakedb'))")
    two = [v for v in db["profiles"].values() if v["email"] == "two@example.com"][0]
    print("agent two now:", two["plan"], "| trial ends in days:", round((__import__('datetime').datetime.fromisoformat(two["trial_ends_at"].replace('Z','+00:00')) - __import__('datetime').datetime.now(__import__('datetime').timezone.utc)).days))
    print("tiles:", [t.replace("\n", " ") for t in pg.locator(".adm-tiles .tile").all_inner_texts()])
    pg.click(".modesw a[href='#/today']"); pg.wait_for_timeout(800); print("back in app:", pg.evaluate("location.hash"), "| switch on:", pg.inner_text(".modesw a.on"))
    pg.click("[data-act=sign-out]"); pg.wait_for_timeout(800); pg.goto(url + "#signin"); pg.wait_for_timeout(400)
    # an unconfirmed account that tries to sign in is sent to the code screen
    pg.evaluate("""() => { const db = JSON.parse(localStorage.getItem('__fakedb')); db.users['u3'] = { id: 'u3', email: 'three@example.com', password: 'three-pass-1', verified: false, user_metadata: {} }; localStorage.setItem('__fakedb', JSON.stringify(db)); }""")
    pg.reload(); pg.wait_for_timeout(600); pg.fill("#authf input[name=email]", "three@example.com"); pg.fill("#authf input[name=password]", "three-pass-1"); pg.click("#authf button"); pg.wait_for_timeout(600)
    print("unconfirmed sign-in shows:", pg.inner_text("#auth h1"))
    pg.screenshot(path=str(out/"verify.png"))
    print("ERRORS:", errs or "none")
