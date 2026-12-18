import pathlib
from playwright.sync_api import sync_playwright
root = pathlib.Path(__file__).resolve().parent.parent; v = root/"test"/"vendor"; out = root/"test"/"shots"
fr=(v/"fr/package/files/fraunces-latin-full-normal.woff2").as_uri(); fri=(v/"fr/package/files/fraunces-latin-full-italic.woff2").as_uri(); it=(v/"in/package/files/inter-latin-wght-normal.woff2").as_uri()
css=f"@font-face{{font-family:Fraunces;src:url({fr});font-weight:100 900}}@font-face{{font-family:Fraunces;src:url({fri});font-weight:100 900;font-style:italic}}@font-face{{font-family:Inter;src:url({it});font-weight:100 900}}"
errs=[]
with sync_playwright() as p:
    b=p.chromium.launch(executable_path="/usr/bin/google-chrome",args=["--no-sandbox","--allow-file-access-from-files"])
    for name,vp in [("site-desk",{"width":1400,"height":900}),("site-mob",{"width":390,"height":844})]:
        pg=b.new_page(viewport=vp); pg.on("pageerror",lambda e: errs.append(str(e)))
        pg.route("**/fonts.googleapis.com/**",lambda r: r.fulfill(body=css,content_type="text/css"))
        pg.goto((root/"site"/"index.html").as_uri()); pg.wait_for_timeout(700)
        pg.screenshot(path=str(out/f"{name}.png"),full_page=True)
        if name=="site-desk":
            pg.click(".bill button[data-b=q]"); pg.wait_for_timeout(100); pg.locator("#pricing").screenshot(path=str(out/"site-price.png"))
            pg.fill("#c-size","400"); pg.dispatch_event("#c-size","input"); print("gci 400:", pg.inner_text("#o-gci"))
        pg.close()
print("ERRORS:", errs or "none")
