"""Inline src/ into a single index.html (the repo ships one file, like Nate's other projects)."""
import pathlib

root = pathlib.Path(__file__).parent
src = root / "src"
css = (src / "styles.css").read_text()
js = "\n".join((src / f).read_text() for f in sorted(p.name for p in src.glob("*.js")))
html = (src / "template.html").read_text()
html = html.replace("/*STYLES*/", css).replace("/*SCRIPT*/", js)
(root / "index.html").write_text(html)
print(f"index.html: {len(html):,} bytes")
