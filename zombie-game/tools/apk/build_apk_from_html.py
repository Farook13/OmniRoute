"""Build zombie-shinu.apk from ONE self-contained HTML file.

The HTML is placed verbatim at assets/index.html (the WebActivity loads
file:///android_asset/index.html), so the file must not reference external
local assets — everything (JS/CSS/images) must be inlined or data: URIs.
The packaged bytes are verified identical (md5) to the input file.

Usage:
    .apkenv/bin/python zombie-game/tools/apk/build_apk_from_html.py [html] [apk]
Defaults: <repo>/zombie-shinu.html -> zombie-game/dist/zombie-shinu.apk
"""
import hashlib
import os
import re
import struct
import sys
import zipfile
import zlib

HERE = os.path.dirname(os.path.abspath(__file__))
GAME_ROOT = os.path.dirname(os.path.dirname(HERE))  # zombie-game/
REPO_ROOT = os.path.dirname(GAME_ROOT)
BUILD = os.path.join(GAME_ROOT, "build", "apk-html")
sys.path.insert(0, HERE)
from axml import build_nightfall_manifest  # noqa: E402
from dex import build_webactivity_dex  # noqa: E402
from signer import sign_apk  # noqa: E402


def main():
    html_path = sys.argv[1] if len(sys.argv) > 1 else os.path.join(REPO_ROOT, "zombie-shinu.html")
    apk_path = sys.argv[2] if len(sys.argv) > 2 else os.path.join(GAME_ROOT, "dist", "zombie-shinu.apk")
    html = open(html_path, "rb").read()
    text = html.decode("utf-8", errors="strict")

    # The APK contains only index.html — any non-data, non-fragment local
    # reference (./bundle.js, assets/..., http...) would 404 in the WebView.
    refs = re.findall(r'(?:src|href)="([^"]*)"', text)
    external = [r for r in refs if r and not r.startswith(("data:", "#"))]
    assert not external, f"HTML references external files (would break in APK): {external[:5]}"
    assert "<title>Zombie Shinu" in text, "unexpected HTML (no Zombie Shinu title)"
    print(f"input html: {html_path} ({len(html):,} bytes, md5={hashlib.md5(html).hexdigest()})")

    os.makedirs(BUILD, exist_ok=True)
    os.makedirs(os.path.dirname(apk_path), exist_ok=True)
    manifest = build_nightfall_manifest()
    dex = build_webactivity_dex()
    unsigned = os.path.join(BUILD, "zombie-shinu-unsigned.apk")
    with zipfile.ZipFile(unsigned, "w", zipfile.ZIP_DEFLATED) as z:
        z.writestr("AndroidManifest.xml", manifest)
        z.writestr("classes.dex", dex)
        z.writestr("assets/index.html", html)
    sign_apk(unsigned, apk_path)
    print(f"signed: {apk_path} ({os.path.getsize(apk_path):,} bytes)")

    # ---- validate ----
    from pyaxmlparser import APK

    a = APK(apk_path)
    assert a.get_package() == "com.nightfall.app", a.get_package()
    assert a.get_main_activity() and "WebActivity" in a.get_main_activity()
    assert "android.permission.INTERNET" in (a.get_permissions() or [])
    with zipfile.ZipFile(apk_path) as z:
        names = set(z.namelist())
        for required in ("AndroidManifest.xml", "classes.dex", "META-INF/MANIFEST.MF",
                         "META-INF/CERT.SF", "META-INF/CERT.RSA", "assets/index.html"):
            assert required in names, f"missing entry: {required}"
        packaged = z.read("assets/index.html")
        assert packaged == html, "packaged index.html differs from input!"
        d = z.read("classes.dex")
        assert d[:8] == b"dex\n035\x00", "dex magic"
        assert hashlib.sha1(d[32:]).digest() == d[12:32], "dex sha1"
        assert zlib.adler32(d[12:]) & 0xFFFFFFFF == struct.unpack_from("<I", d, 8)[0], "dex adler32"
        assert struct.unpack_from("<I", d, 32)[0] == len(d), "dex file_size"
    print("validation OK: package=com.nightfall.app, packaged HTML is byte-identical to input")
    print(f"\nDONE -> {apk_path}")


if __name__ == "__main__":
    main()
