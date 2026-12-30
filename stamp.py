"""Run before publishing: gives every script and picture a version from its contents, so a phone never
mixes files it saved earlier with new ones. Usage: python3 stamp.py"""
import hashlib, json, pathlib, re

pub = pathlib.Path(__file__).parent / "public"
tag = lambda *files: hashlib.sha256(b"".join(f.read_bytes() for f in files)).hexdigest()[:8]

js = pub / "lilith.js"
text = js.read_text()
text = re.sub(r'"chamber\.jpg(\?v=\w+)?"', f'"chamber.jpg?v={tag(pub / "chamber.jpg")}"', text)
for name in ("lilith.webp", "lilith-noir.webp", "fire-mask.jpg", "fire-mask-noir.jpg"):
    text = re.sub(rf'("{re.escape(name)}": ")[^"]*"', rf'\g<1>{name}?v={tag(pub / name)}"', text)
js.write_text(text)

scripts = sorted(p for p in pub.glob("*.js") if p.name != "coi-sw.js")
version = tag(*scripts)
maps = json.dumps({"imports": {f"./{p.name}": f"./{p.name}?v={version}" for p in scripts}}, separators=(",", ":"))
page = pub / "index.html"
html = page.read_text()
html = re.sub(r'  <script type="importmap">.*?</script>\n', "", html)
html = html.replace('  <link rel="stylesheet"', f'  <script type="importmap">{maps}</script>\n  <link rel="stylesheet"', 1)
html = re.sub(r'href="style\.css(\?v=\w+)?"', f'href="style.css?v={tag(pub / "style.css")}"', html)
html = re.sub(r'href="lilith\.webp(\?v=\w+)?"', f'href="lilith.webp?v={tag(pub / "lilith.webp")}"', html)
html = re.sub(r'src="app\.js(\?v=\w+)?"', f'src="app.js?v={version}"', html)
page.write_text(html)
print("version", version)
