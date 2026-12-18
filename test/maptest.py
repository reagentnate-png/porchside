"""Exercise the map view with a local copy of Leaflet (the CDN is blocked in this sandbox)."""
import pathlib
from playwright.sync_api import sync_playwright

root = pathlib.Path(__file__).resolve().parent.parent
url = (root / "test" / "local-index.html").as_uri()
dist = root / "test" / "vendor" / "package" / "dist"
out = root / "test" / "shots"
errors = []
TILE = bytes.fromhex("89504e470d0a1a0a0000000d4948445200000001000000010806000000" "1f15c4890000000d49444154789c63f8cfc0f01f0005000201" "a5a3a1d40000000049454e44ae426082")

with sync_playwright() as p:
    b = p.chromium.launch(executable_path="/usr/bin/google-chrome", args=["--no-sandbox"])
    pg = b.new_page(viewport={"width": 1400, "height": 900})
    pg.route("**/leaflet.min.js", lambda r: r.fulfill(path=str(dist / "leaflet.js"), content_type="application/javascript"))
    pg.route("**/leaflet.min.css", lambda r: r.fulfill(path=str(dist / "leaflet.css"), content_type="text/css"))
    pg.route("**/tile.openstreetmap.org/**", lambda r: r.fulfill(body=TILE, content_type="image/png"))
    pg.route("**/fonts.googleapis.com/**", lambda r: r.fulfill(body="", content_type="text/css"))
    pg.on("console", lambda m: errors.append(f"console.{m.type}: {m.text}") if m.type == "error" else None)
    pg.on("pageerror", lambda e: errors.append(f"pageerror: {e}"))
    pg.goto(url + "#/expireds"); pg.wait_for_timeout(600)
    pg.check(".expsel >> nth=0"); pg.check(".expsel >> nth=1"); pg.check(".expsel >> nth=2")
    pg.click("[data-act=exp-route]"); pg.wait_for_timeout(1000)
    print("pins:", pg.locator(".mk").count(), "route numbers:", pg.locator(".mk-num").count())
    pg.click("[data-act=route-quick][data-q=t1]"); pg.wait_for_timeout(500)
    print("stops after 1st-tier:", pg.locator(".stops li").count())
    links = pg.eval_on_selector_all("#mside a[href*='google.com/maps/dir']", "els => els.map(e => e.href)")
    print("maps links:", len(links), links[0][:160] if links else "")
    pg.locator(".mk").nth(5).click(); pg.wait_for_timeout(300)
    print("stops after pin click:", pg.locator(".stops li").count())
    pg.screenshot(path=str(out / "map.png"))
    pg.click("[data-act=route-log][data-o=noans]"); pg.wait_for_timeout(300)
    pg.goto(url + "#/soi"); pg.wait_for_timeout(400); pg.screenshot(path=str(out / "soi2.png"))
    pg.goto(url + "#/goals"); pg.wait_for_timeout(400); pg.screenshot(path=str(out / "goals2.png"))
    b.close()
print("\n".join(errors) if errors else "no errors")
