"""Load every view, click through the main flows, and report console errors and screenshots."""
import sys, pathlib
from playwright.sync_api import sync_playwright

root = pathlib.Path(__file__).resolve().parent.parent
url = (root / "test" / "local-index.html").as_uri()
out = root / "test" / "shots"; out.mkdir(exist_ok=True)
errors = []

with sync_playwright() as p:
    b = p.chromium.launch(executable_path="/usr/bin/google-chrome", args=["--no-sandbox"])
    pg = b.new_page(viewport={"width": 1400, "height": 900})
    pg.on("console", lambda m: errors.append(f"console.{m.type}: {m.text}") if m.type == "error" else None)
    pg.on("pageerror", lambda e: errors.append(f"pageerror: {e}"))
    pg.goto(url); pg.wait_for_timeout(800)
    for r in ["today", "soi", "expireds", "pipeline", "map", "plans", "goals", "settings"]:
        pg.goto(url + "#/" + r); pg.wait_for_timeout(500)
        if "Something went wrong" in pg.inner_text("#main")[:40]: errors.append(f"view {r} crashed: " + pg.inner_text("#main")[:300])
        pg.screenshot(path=str(out / f"{r}.png"))
    # flows
    pg.goto(url + "#/soi"); pg.wait_for_timeout(300)
    pg.click("tbody tr.click >> nth=0"); pg.wait_for_timeout(200)
    pg.click("#drawer [data-act=quicklog] >> nth=0"); pg.wait_for_timeout(200)
    pg.screenshot(path=str(out / "contact-drawer.png"))
    pg.keyboard.press("Escape")
    pg.goto(url + "#/expireds"); pg.wait_for_timeout(300)
    pg.click("tbody tr.click >> nth=0"); pg.wait_for_timeout(200)
    pg.screenshot(path=str(out / "expired-drawer.png"))
    pg.click("#drawer [data-out=appt]"); pg.wait_for_timeout(200)
    pg.keyboard.press("Escape")
    pg.goto(url + "#/today"); pg.wait_for_timeout(300)
    if pg.locator("[data-act=step-done]").count(): pg.click("[data-act=step-done] >> nth=0"); pg.wait_for_timeout(200)
    pg.click("[data-act=show-step] >> nth=0"); pg.wait_for_timeout(200); pg.screenshot(path=str(out / "script-modal.png")); pg.keyboard.press("Escape")
    # plan builder
    pg.goto(url + "#/plans"); pg.wait_for_timeout(300)
    pg.click(".plancard a.btn >> nth=0"); pg.wait_for_timeout(300)
    pg.click(".step >> nth=1"); pg.wait_for_timeout(200)
    pg.click(".pal >> nth=2"); pg.wait_for_timeout(200)
    pg.screenshot(path=str(out / "builder.png"))
    # deal modal
    pg.goto(url + "#/pipeline"); pg.wait_for_timeout(300)
    pg.click(".bcard >> nth=0"); pg.wait_for_timeout(200); pg.screenshot(path=str(out / "deal.png")); pg.keyboard.press("Escape")
    # import SOI csv like Nate's sheet
    csv = root / "test" / "soi.csv"
    csv.write_text("Lead Owner,Lead Type,First Name,Last Name,Email Address,Phone Number,Mailing Address,Property Address,Birthday,Source,Pipeline,Segment,Tags,Assign To,Facebook Profile,Instagram Profile,Connection Tier\n"
                   "Nathaniel Richards,Buyer,Test,Person,,7345551234,,,08/10,Facebook,,,,Nathaniel Richards,https://www.facebook.com/test.person,,1st\n"
                   "Nathaniel Richards,,Second,Guy,,,,,12/18/1990,Instagram,,,Check name,Nathaniel Richards,,https://www.instagram.com/second/,3rd+\n")
    pg.goto(url + "#/settings"); pg.wait_for_timeout(300)
    pg.click("[data-act=import][data-kind=soi]"); pg.wait_for_timeout(200)
    pg.set_input_files("#csvf", str(csv)); pg.wait_for_timeout(400)
    pg.screenshot(path=str(out / "import-map.png"))
    pg.uncheck("#dropsample"); pg.click("#doimp"); pg.wait_for_timeout(300)
    print("import result:", pg.inner_text("#modal")[:200].replace("\n", " "))
    pg.keyboard.press("Escape")
    ecsv = root / "test" / "exp.csv"
    ecsv.write_text("MLS #,Street Number,Street Name,City,Zip Code,List Price,DOM,Expiration Date,Owner Name,Phone 1,Phone 2\n"
                    "20241234,123,Main St,Plymouth,48170,\"$349,900\",88,12/17/2026,Jane Owner,734-555-0101,313-555-0199\n")
    pg.click("[data-act=import][data-kind=expired]"); pg.wait_for_timeout(200)
    pg.set_input_files("#csvf", str(ecsv)); pg.wait_for_timeout(400)
    pg.screenshot(path=str(out / "import-exp.png"))
    pg.uncheck("#dropsample"); pg.click("#doimp"); pg.wait_for_timeout(300)
    print("exp import:", pg.inner_text("#modal")[:200].replace("\n", " "))
    st = pg.evaluate("JSON.parse(localStorage.getItem('porchside-v1'))")
    e = [x for x in st["expireds"] if x.get("mls") == "20241234"][0]
    print("imported expired:", {k: e[k] for k in ["address", "city", "zip", "price", "dom", "expDate", "owner", "phone", "phone2", "status"]})
    c = [x for x in st["contacts"] if x["first"] == "Test"][0]
    print("imported contact:", {k: c.get(k) for k in ["first", "last", "phone", "birthday", "tier", "source", "fb", "homeowner"]})
    # mobile
    pg.set_viewport_size({"width": 390, "height": 844}); pg.goto(url + "#/today"); pg.wait_for_timeout(400); pg.screenshot(path=str(out / "mobile-today.png"))
    pg.goto(url + "#/soi"); pg.wait_for_timeout(300); pg.screenshot(path=str(out / "mobile-soi.png"))
    b.close()
print("\n".join(errors) if errors else "no errors")
