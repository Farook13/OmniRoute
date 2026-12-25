"""Build the distributable web release of Zombie Shinu.

Outputs (repo root):
  zombie-shinu.html      single self-contained HTML — inline CSS, inline
                         logo/favicon (data URIs), inline esbuild bundle.
                         Opens by double-clicking (file://), no server needed.
  zombie-shinu-web.zip   the same single file PLUS the hostable folder
                         version (index.html, style.css, src/, lib/,
                         assets/, server.js) and HOW-TO-PLAY.txt.

Usage:  python3 zombie-game/tools/make-web-release.py
"""
import base64
import os
import subprocess
import sys
import zipfile

HERE = os.path.dirname(os.path.abspath(__file__))
GAME_ROOT = os.path.dirname(HERE)  # zombie-game/ (this file lives in tools/)
REPO_ROOT = os.path.dirname(GAME_ROOT)
BUILD = os.path.join(GAME_ROOT, "build", "web")
OUT_HTML = os.path.join(REPO_ROOT, "zombie-shinu.html")
OUT_ZIP = os.path.join(REPO_ROOT, "zombie-shinu-web.zip")

HOW_TO_PLAY = """ZOMBIE SHINU — how to play
=========================

EASIEST WAY (no server, no internet):
  Double-click  zombie-shinu.html
  It is one self-contained file: works in Chrome, Edge or Firefox,
  straight from your computer or phone files, even offline.

HOSTED / WEB VERSION:
  1. Unzip this file.
  2. Run:  node server.js        (inside the zombie-shinu folder)
     or serve the folder with any static web server.
  3. Open http://localhost:3000 and press DEPLOY.

CONTROLS
  Desktop : WASD move · mouse aim · LMB fire · RMB aim · R reload ·
            1-4 weapons · SHIFT sprint · CTRL/C crouch · SPACE jump · F melee
  Mobile  : landscape — left thumb joystick, right thumb look,
            on-screen buttons for fire / aim / jump / reload.

NOTE: the normal index.html version loads ES modules, so it must be
served over http(s) — opening it directly with file:// will NOT work.
The single-file zombie-shinu.html is the double-click version.

20 MB EDITION: this zip also carries assets/hd/*.png, a high-resolution
procedural texture pack (ground, road, wall, brick, metal, roof) used by
the hosted web version and the APK. The single-file HTML generates its
textures at runtime instead, so it stays light and self-contained.
The world includes alpha-mapped foliage (leaves, grass, ivy, chain-link
fences, puddles, cracked glass) and extra procedural modeling (living
trees, bushes, rubble piles, concrete barriers).
"""


def build_bundle() -> bytes:
    os.makedirs(BUILD, exist_ok=True)
    bundle = os.path.join(BUILD, "bundle.min.js")
    subprocess.run(
        [
            "npx", "esbuild",
            os.path.join("src", "main.js"),
            "--bundle", "--format=iife", "--minify",
            f"--outfile={bundle}",
            "--alias:three=" + os.path.join(GAME_ROOT, "lib", "three.module.js"),
            "--log-level=warning",
        ],
        cwd=GAME_ROOT, check=True,
    )
    data = open(bundle, "rb").read()
    assert b"</script" not in data.lower(), "bundle contains </script — refusing to inline"
    print(f"bundle: {len(data):,} bytes")
    return data


def build_single_html(bundle: bytes) -> str:
    import re

    html = open(os.path.join(GAME_ROOT, "index.html")).read()
    css = open(os.path.join(GAME_ROOT, "style.css")).read()
    assert "</style" not in css.lower()

    favicon = "data:image/png;base64," + base64.b64encode(
        open(os.path.join(GAME_ROOT, "assets", "favicon.png"), "rb").read()
    ).decode()
    logo = "data:image/jpeg;base64," + base64.b64encode(
        open(os.path.join(GAME_ROOT, "assets", "logo-web.jpg"), "rb").read()
    ).decode()

    html, n = re.subn(r'\s*<script type="importmap">.*?</script>', "", html, flags=re.S)
    assert n == 1, f"importmap removal failed ({n})"

    html, n = re.subn(
        r'<link rel="stylesheet" href="\./style\.css" />',
        lambda m: "<style>\n" + css + "\n</style>",
        html,
    )
    assert n == 1, f"stylesheet inline failed ({n})"

    assert html.count('href="assets/favicon.png"') == 1
    html = html.replace('href="assets/favicon.png"', f'href="{favicon}"')
    assert html.count('src="assets/logo-web.jpg"') == 1
    html = html.replace('src="assets/logo-web.jpg"', f'src="{logo}"')

    html, n = re.subn(
        r'<script type="module" src="\./src/main\.js"></script>',
        lambda m: "<script>\n" + bundle.decode() + "\n</script>",
        html,
    )
    assert n == 1, f"module script replacement failed ({n})"
    assert "importmap" not in html and "./src/main.js" not in html and "./style.css" not in html
    assert 'src="assets/' not in html and 'href="assets/' not in html
    return html


def build_zip(single_html: str):
    def arc(rel):
        return os.path.join("zombie-shinu", rel).replace(os.sep, "/")

    with zipfile.ZipFile(OUT_ZIP, "w", zipfile.ZIP_DEFLATED) as z:
        z.writestr(arc("zombie-shinu.html"), single_html)
        z.writestr(arc("HOW-TO-PLAY.txt"), HOW_TO_PLAY)
        for rel in ("index.html", "style.css", "server.js", "README.md"):
            z.write(os.path.join(GAME_ROOT, rel), arc(rel))
        for rel in ("assets/favicon.png", "assets/logo-web.jpg"):
            z.write(os.path.join(GAME_ROOT, rel), arc(rel))
        # HD texture pack (20 MB edition) — used by the hosted web version
        # (and the APK); the single-file HTML falls back to runtime
        # procedural canvas textures when these files are not beside it
        hd_dir = os.path.join(GAME_ROOT, "assets", "hd")
        if os.path.isdir(hd_dir):
            for fn in sorted(os.listdir(hd_dir)):
                if fn.endswith(".png"):
                    z.write(os.path.join(hd_dir, fn), arc(f"assets/hd/{fn}"))
        # lib: three.module.js (the importmap target) imports ./three.core.js
        for fn in ("three.module.js", "three.core.js"):
            z.write(os.path.join(GAME_ROOT, "lib", fn), arc(f"lib/{fn}"))
        # src/** (game sources)
        src_root = os.path.join(GAME_ROOT, "src")
        for dirpath, _dirs, files in os.walk(src_root):
            for fn in sorted(files):
                if fn.endswith(".js"):
                    full = os.path.join(dirpath, fn)
                    z.write(full, arc(os.path.relpath(full, GAME_ROOT)))
    print(f"zip:    {OUT_ZIP} ({os.path.getsize(OUT_ZIP):,} bytes)")


def main():
    bundle = build_bundle()
    single = build_single_html(bundle)
    open(OUT_HTML, "w").write(single)
    print(f"html:   {OUT_HTML} ({os.path.getsize(OUT_HTML):,} bytes)")
    build_zip(single)
    print("DONE")


if __name__ == "__main__":
    main()
