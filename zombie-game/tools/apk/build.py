"""Build zombie-shinu.apk — pure-Python APK build (no Android SDK required).

Steps:
  1. esbuild: bundle src/main.js (+ vendored three.js) into a classic IIFE
  2. transform index.html (drop importmap/module script -> bundle.js)
  3. generate binary AndroidManifest.xml (tools/apk/axml.py)
  4. generate classes.dex with the WebView launcher (tools/apk/dex.py)
  5. assemble + v1-sign (tools/apk/signer.py)
  6. validate with pyaxmlparser

Usage:  .apkenv/bin/python tools/apk/build.py
"""
import os
import shutil
import subprocess
import sys
import zipfile

HERE = os.path.dirname(os.path.abspath(__file__))
GAME_ROOT = os.path.dirname(os.path.dirname(HERE))  # zombie-game/
BUILD = os.path.join(GAME_ROOT, "build", "apk")
ASSETS = os.path.join(BUILD, "assets")
DIST = os.path.join(GAME_ROOT, "dist")
APK = os.path.join(DIST, "zombie-shinu.apk")

sys.path.insert(0, HERE)
from axml import build_nightfall_manifest  # noqa: E402
from dex import build_webactivity_dex  # noqa: E402
from signer import sign_apk  # noqa: E402


def run_esbuild():
    os.makedirs(ASSETS, exist_ok=True)
    subprocess.run(
        [
            "npx", "esbuild",
            os.path.join("src", "main.js"),
            "--bundle", "--format=iife",
            f"--outfile={os.path.join(ASSETS, 'bundle.js')}",
            "--alias:three=" + os.path.join(GAME_ROOT, "lib", "three.module.js"),
            "--log-level=warning",
        ],
        cwd=GAME_ROOT, check=True,
    )
    # transform index.html
    import re
    html = open(os.path.join(GAME_ROOT, "index.html")).read()
    html = re.sub(r"\s*<script type=\"importmap\">.*?</script>", "", html, flags=re.S)
    html, n = re.subn(
        r'<script type="module" src="\./src/main\.js"></script>',
        '<script src="./bundle.js"></script>',
        html,
    )
    assert n == 1, f"module script replacement failed ({n})"
    assert "importmap" not in html
    # image assets live at the web root (assets/...) but android_asset mirrors
    # the game root — rewrite so relative paths resolve in both environments
    html = html.replace('src="assets/', 'src="./').replace('href="assets/', 'href="./')
    open(os.path.join(ASSETS, "index.html"), "w").write(html)
    shutil.copy(os.path.join(GAME_ROOT, "style.css"), os.path.join(ASSETS, "style.css"))
    for fn in ("logo-web.jpg", "favicon.png"):
        shutil.copy(os.path.join(GAME_ROOT, "assets", fn), os.path.join(ASSETS, fn))
    # HD texture pack (20 MB edition): copied verbatim; the game loads
    # them via enhanceWithHD() and falls back to canvas textures if absent
    hd_dir = os.path.join(GAME_ROOT, "assets", "hd")
    if os.path.isdir(hd_dir):
        shutil.copytree(hd_dir, os.path.join(ASSETS, "hd"), dirs_exist_ok=True)
        hd_bytes = sum(os.path.getsize(os.path.join(hd_dir, f)) for f in os.listdir(hd_dir))
        print(f"      hd pack: {hd_bytes:,} bytes")
    print(f"[1/4] bundle: {os.path.getsize(os.path.join(ASSETS, 'bundle.js')):,} bytes")


def build_unsigned() -> str:
    os.makedirs(BUILD, exist_ok=True)
    manifest = build_nightfall_manifest()
    open(os.path.join(BUILD, "AndroidManifest.xml"), "wb").write(manifest)
    dex = build_webactivity_dex()
    open(os.path.join(BUILD, "classes.dex"), "wb").write(dex)
    print(f"[2/4] manifest: {len(manifest):,} bytes | dex: {len(dex):,} bytes")

    unsigned = os.path.join(BUILD, "zombie-shinu-unsigned.apk")
    with zipfile.ZipFile(unsigned, "w", zipfile.ZIP_DEFLATED) as z:
        z.writestr("AndroidManifest.xml", manifest)
        z.writestr("classes.dex", dex)
        for dirpath, _dirs, files in os.walk(ASSETS):
            for fn in sorted(files):
                full = os.path.join(dirpath, fn)
                arc = "assets/" + os.path.relpath(full, ASSETS).replace(os.sep, "/")
                z.write(full, arc)
    print(f"[3/4] unsigned apk: {os.path.getsize(unsigned):,} bytes")
    return unsigned


def validate(apk_path: str):
    from pyaxmlparser import APK

    a = APK(apk_path)
    pkg = a.get_package()
    act = a.get_main_activity()
    perms = a.get_permissions()
    assert pkg == "com.nightfall.app", f"package: {pkg}"
    assert act and "WebActivity" in act, f"main activity: {act}"
    assert "android.permission.INTERNET" in (perms or []), f"perms: {perms}"

    with zipfile.ZipFile(apk_path) as z:
        names = set(z.namelist())
        for required in (
            "AndroidManifest.xml", "classes.dex",
            "META-INF/MANIFEST.MF", "META-INF/CERT.SF", "META-INF/CERT.RSA",
            "assets/index.html", "assets/bundle.js", "assets/style.css",
            "assets/logo-web.jpg", "assets/favicon.png",
        ):
            assert required in names, f"missing entry: {required}"
        hd_dir = os.path.join(GAME_ROOT, "assets", "hd")
        if os.path.isdir(hd_dir):
            for fn in sorted(os.listdir(hd_dir)):
                if fn.endswith(".png"):
                    assert f"assets/hd/{fn}" in names, f"missing HD texture: assets/hd/{fn}"
        # dex sanity: magic + header consistency
        dex = z.read("classes.dex")
        assert dex[:8] == b"dex\n035\x00", "dex magic"
        import struct
        import hashlib
        import zlib
        sig = hashlib.sha1(dex[32:]).digest()
        assert sig == dex[12:32], "dex sha1 mismatch"
        csum = zlib.adler32(dex[12:]) & 0xFFFFFFFF
        assert csum == struct.unpack_from("<I", dex, 8)[0], "dex adler32 mismatch"
        file_size = struct.unpack_from("<I", dex, 32)[0]
        assert file_size == len(dex), f"dex file_size {file_size} != {len(dex)}"
        # manifest must not be plain text
        mf = z.read("AndroidManifest.xml")
        assert mf[:2] != b"<?", "manifest is plain XML, expected binary AXML"
    print(f"[4/4] validation OK: package={pkg} activity={act} perms={perms}")


def main():
    run_esbuild()
    unsigned = build_unsigned()
    os.makedirs(DIST, exist_ok=True)
    sign_apk(unsigned, APK)
    print(f"      signed: {APK} ({os.path.getsize(APK):,} bytes)")
    validate(APK)
    print(f"\nDONE -> {APK}")


if __name__ == "__main__":
    main()
