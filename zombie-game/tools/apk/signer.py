"""APK v1 (JAR) signing in pure Python + openssl.

Produces META-INF/MANIFEST.MF, META-INF/CERT.SF and META-INF/CERT.RSA
(PKCS#7 SignedData) — the classic signature scheme. Android accepts
v1-only APKs as long as targetSdkVersion < 30 (we target 28).
"""
import base64
import hashlib
import os
import subprocess


def _b64sha256(data: bytes) -> str:
    return base64.b64encode(hashlib.sha256(data).digest()).decode("ascii")


def _wrap(line: str) -> bytes:
    """JAR manifest line: CRLF, max 72 bytes per physical line, ' ' continuations."""
    raw = line.encode("utf-8")
    if len(raw) <= 72:
        return raw + b"\r\n"
    out = bytearray()
    first = True
    while raw:
        take = 72 if first else 71
        chunk = raw[:take]
        raw = raw[take:]
        if not first:
            out += b" "
        out += chunk
        out += b"\r\n"
        first = False
    return bytes(out)


def _section(name: str, digest: str) -> bytes:
    return _wrap(f"Name: {name}") + _wrap(f"SHA-256-Digest: {digest}") + b"\r\n"


def generate_keypair(outdir: str) -> tuple[str, str]:
    cert = os.path.join(outdir, "cert.pem")
    key = os.path.join(outdir, "key.pem")
    if not (os.path.exists(cert) and os.path.exists(key)):
        subprocess.run(
            [
                "openssl", "req", "-x509", "-newkey", "rsa:2048",
                "-keyout", key, "-out", cert,
                "-days", "7300", "-nodes",
                "-subj", "/CN=Zombie Shinu/O=Zombie Shinu Build/C=US",
            ],
            check=True, capture_output=True,
        )
    return cert, key


def sign_apk(unsigned_apk: str, signed_apk: str) -> None:
    """Read an unsigned APK zip, add signature files, write signed APK."""
    import zipfile

    cert, key = generate_keypair(os.path.dirname(os.path.abspath(signed_apk)))

    with zipfile.ZipFile(unsigned_apk, "r") as zin:
        entries = [(i.filename, zin.read(i.filename)) for i in zin.infolist()]

    # ---- MANIFEST.MF ----
    mf = b"Manifest-Version: 1.0\r\nCreated-By: Zombie Shinu Build\r\n\r\n"
    sections = {}
    for name, data in entries:
        sec = _section(name, _b64sha256(data))
        sections[name] = sec
        mf += sec

    # ---- CERT.SF ----
    sf = (
        b"Signature-Version: 1.0\r\n"
        b"Created-By: Zombie Shinu Build\r\n"
        + _wrap("SHA-256-Digest-Manifest: " + _b64sha256(mf))
        + b"\r\n"
    )
    for name, sec in sections.items():
        sf += _section(name, _b64sha256(sec))

    # ---- CERT.RSA (PKCS#7 SignedData over CERT.SF) ----
    rsa_path = signed_apk + ".sf.rsa.tmp"
    sf_path = signed_apk + ".sf.tmp"
    with open(sf_path, "wb") as f:
        f.write(sf)
    subprocess.run(
        [
            "openssl", "cms", "-sign", "-binary",
            "-in", sf_path,
            "-signer", cert, "-inkey", key,
            "-md", "sha256", "-nosmimecap",
            "-outform", "DER", "-out", rsa_path,
        ],
        check=True, capture_output=True,
    )
    # self-check: verify signature integrity (ignore untrusted signer)
    subprocess.run(
        [
            "openssl", "cms", "-verify", "-inform", "DER",
            "-in", rsa_path, "-content", sf_path,
            "-noverify", "-out", os.devnull,
        ],
        check=True, capture_output=True,
    )
    with open(rsa_path, "rb") as f:
        rsa = f.read()
    os.remove(sf_path)
    os.remove(rsa_path)

    # ---- write signed apk (signature entries last, like jarsigner) ----
    with zipfile.ZipFile(signed_apk, "w", zipfile.ZIP_DEFLATED) as zout:
        for name, data in entries:
            zout.writestr(name, data)
        zout.writestr("META-INF/MANIFEST.MF", mf)
        zout.writestr("META-INF/CERT.SF", sf)
        zout.writestr("META-INF/CERT.RSA", rsa)
