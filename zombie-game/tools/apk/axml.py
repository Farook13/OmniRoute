"""Minimal binary Android XML (AXML) writer for AndroidManifest.xml.

Format references: AOSP frameworks/base/libs/androidfw/include/androidfw/ResourceTypes.h
Attribute resource IDs are the stable public IDs from AOSP
frameworks/base/core/res/res/values/public.xml (verified against the
aosp-mirror public.xml fetched during the build).
"""
import struct

# ---- stable android.R.attr ids (verified against AOSP public.xml) ----
ATTR_THEME = 0x01010000
ATTR_LABEL = 0x01010001
ATTR_NAME = 0x01010003
ATTR_EXPORTED = 0x01010010
ATTR_SCREEN_ORIENTATION = 0x0101001e
ATTR_MIN_SDK = 0x0101020c
ATTR_VERSION_CODE = 0x0101021b
ATTR_VERSION_NAME = 0x0101021c
ATTR_TARGET_SDK = 0x01010270
# android.R.style.Theme.NoTitleBar.Fullscreen
STYLE_FULLSCREEN = 0x01030007

ANDROID_NS = "http://schemas.android.com/apk/res/android"

NO_INDEX = 0xFFFFFFFF

# typed value data types (Res_value::TYPE_*)
TYPE_REFERENCE = 0x01
TYPE_STRING = 0x03
TYPE_INT_DEC = 0x10
TYPE_INT_BOOLEAN = 0x12

# chunk types
RES_XML_TYPE = 0x0003
RES_STRING_POOL_TYPE = 0x0001
RES_XML_RESOURCE_MAP_TYPE = 0x0180
RES_XML_START_NAMESPACE_TYPE = 0x0100
RES_XML_END_NAMESPACE_TYPE = 0x0101
RES_XML_START_ELEMENT_TYPE = 0x0102
RES_XML_END_ELEMENT_TYPE = 0x0103

UTF8_FLAG = 0x100

KNOWN_ATTR_IDS = {
    "theme": ATTR_THEME,
    "label": ATTR_LABEL,
    "name": ATTR_NAME,
    "exported": ATTR_EXPORTED,
    "screenOrientation": ATTR_SCREEN_ORIENTATION,
    "minSdkVersion": ATTR_MIN_SDK,
    "versionCode": ATTR_VERSION_CODE,
    "versionName": ATTR_VERSION_NAME,
    "targetSdkVersion": ATTR_TARGET_SDK,
}


def _u16(x):
    return struct.pack("<H", x & 0xFFFF)


def _u32(x):
    return struct.pack("<I", x & 0xFFFFFFFF)


def _uleb128(value: int) -> bytes:
    out = bytearray()
    while True:
        b = value & 0x7F
        value >>= 7
        if value:
            out.append(b | 0x80)
        else:
            out.append(b)
            return bytes(out)


def _utf8_string(s: str) -> bytes:
    """UTF-8 string pool entry: uleb128(utf16_len) uleb128(byte_len) bytes 0x00."""
    data = s.encode("utf-8")
    u16_len = sum(2 if ord(c) > 0xFFFF else 1 for c in s)
    return _uleb128(u16_len) + _uleb128(len(data)) + data + b"\x00"


def _pad4(b: bytes) -> bytes:
    return b + b"\x00" * ((4 - len(b) % 4) % 4)


class AxmlBuilder:
    def __init__(self):
        # ("start"|"end", ns, name, attrs)
        # attrs: list of (attr_ns|None, attr_name, type, data, raw_str|None)
        self._elements = []

    def start(self, ns: str | None, name: str, attrs: list):
        norm = []
        for a in attrs:
            a_ns, a_name, typ, data = a[0], a[1], a[2], a[3]
            raw = a[4] if len(a) > 4 else None
            norm.append((a_ns, a_name, typ, data, raw))
        self._elements.append(("start", ns, name, norm))
        return self

    def end(self, ns: str | None, name: str):
        self._elements.append(("end", ns, name, None))
        return self

    def _collect_strings(self):
        """Attr-name strings first (covered by the resource map), then the rest."""
        referenced_known = set()
        others = ["android", ANDROID_NS]

        def add(s):
            if s and s not in others:
                others.append(s)

        for kind, ns, name, attrs in self._elements:
            add(name)
            if kind == "start" and attrs:
                for a_ns, a_name, typ, data, raw in attrs:
                    add(a_name)
                    if raw:
                        add(raw)
                    if a_name in KNOWN_ATTR_IDS:
                        referenced_known.add(a_name)

        attr_entries = sorted(
            ((n, KNOWN_ATTR_IDS[n]) for n in referenced_known),
            key=lambda x: x[1],
        )
        strings = [n for n, _ in attr_entries]
        res_ids = [r for _, r in attr_entries]
        for s in others:
            if s not in strings:
                strings.append(s)
        return strings, res_ids

    def build(self) -> bytes:
        strings, res_ids = self._collect_strings()

        def sid(s):
            return strings.index(s)

        # ---- string pool chunk (headerSize = 28 = sizeof(ResStringPool_header)) ----
        enc = [_utf8_string(s) for s in strings]
        offsets, pos = [], 0
        for e in enc:
            offsets.append(pos)
            pos += len(e)
        pool_header_size = 28
        strings_start = pool_header_size + 4 * len(strings)
        fields = (
            _u32(len(strings))
            + _u32(0)  # styleCount
            + _u32(UTF8_FLAG)
            + _u32(strings_start)
            + _u32(0)  # stylesStart
        )
        rest = _pad4(b"".join(_u32(o) for o in offsets) + b"".join(enc))
        # chunk size = headerSize (8 + 20 field bytes) + rest
        string_pool = (
            _u16(RES_STRING_POOL_TYPE)
            + _u16(pool_header_size)
            + _u32(pool_header_size + len(rest))
            + fields
            + rest
        )

        # ---- resource map: maps string indices 0..len(res_ids)-1 -> attr ids ----
        res_map = b""
        if res_ids:
            body = b"".join(_u32(r) for r in res_ids)
            res_map = _u16(RES_XML_RESOURCE_MAP_TYPE) + _u16(8) + _u32(8 + len(body)) + body

        ns_uri = sid(ANDROID_NS)

        def node(ctype, payload):
            return (
                _u16(ctype)
                + _u16(16)
                + _u32(16 + len(payload))
                + _u32(1)  # lineNumber
                + _u32(NO_INDEX)  # comment
                + payload
            )

        def start_ns():
            return node(RES_XML_START_NAMESPACE_TYPE, _u32(sid("android")) + _u32(ns_uri))

        def end_ns():
            return node(RES_XML_END_NAMESPACE_TYPE, _u32(sid("android")) + _u32(ns_uri))

        def typed(typ, data):
            return _u16(8) + bytes([0, typ]) + _u32(data)

        def start_element(ns, name, attrs):
            attr_bytes = b""
            for a_ns, a_name, typ, data, raw in attrs:
                if a_ns == ANDROID_NS:
                    ns_i = ns_uri
                elif a_ns is None:
                    ns_i = NO_INDEX
                else:
                    ns_i = sid(a_ns)
                if typ == TYPE_STRING and raw is not None:
                    data = sid(raw)
                raw_i = sid(raw) if raw is not None else NO_INDEX
                attr_bytes += _u32(ns_i) + _u32(sid(a_name)) + _u32(raw_i) + typed(typ, data)
            ext = (
                _u32(ns_uri if ns else NO_INDEX)
                + _u32(sid(name))
                + _u16(0x14)  # attributeStart (from attrExt start)
                + _u16(20)  # attributeSize
                + _u16(len(attrs))
                + _u16(0)  # idIndex
                + _u16(0)  # classIndex
                + _u16(0)  # styleIndex
            )
            return node(RES_XML_START_ELEMENT_TYPE, ext + attr_bytes)

        def end_element(ns, name):
            payload = _u32(ns_uri if ns else NO_INDEX) + _u32(sid(name))
            return node(RES_XML_END_ELEMENT_TYPE, payload)

        chunks = [start_ns()]
        for kind, ns, name, attrs in self._elements:
            chunks.append(start_element(ns, name, attrs) if kind == "start" else end_element(ns, name))
        chunks.append(end_ns())

        body = string_pool + res_map + b"".join(chunks)
        return _u16(RES_XML_TYPE) + _u16(8) + _u32(8 + len(body)) + body


def build_nightfall_manifest() -> bytes:
    """The Zombie Shinu launcher manifest."""
    b = AxmlBuilder()
    b.start(None, "manifest", [
        (None, "package", TYPE_STRING, 0, "com.nightfall.app"),
        (ANDROID_NS, "versionCode", TYPE_INT_DEC, 1),
        (ANDROID_NS, "versionName", TYPE_STRING, 0, "1.0"),
    ])
    b.start(None, "uses-sdk", [
        (ANDROID_NS, "minSdkVersion", TYPE_INT_DEC, 26),
        (ANDROID_NS, "targetSdkVersion", TYPE_INT_DEC, 28),
    ])
    b.end(None, "uses-sdk")
    b.start(None, "uses-permission", [
        (ANDROID_NS, "name", TYPE_STRING, 0, "android.permission.INTERNET"),
    ])
    b.end(None, "uses-permission")
    b.start(None, "application", [
        (ANDROID_NS, "label", TYPE_STRING, 0, "Zombie Shinu"),
        (ANDROID_NS, "theme", TYPE_REFERENCE, STYLE_FULLSCREEN),
    ])
    b.start(None, "activity", [
        (ANDROID_NS, "name", TYPE_STRING, 0, "com.nightfall.app.WebActivity"),
        (ANDROID_NS, "exported", TYPE_INT_BOOLEAN, 0xFFFFFFFF),
        (ANDROID_NS, "screenOrientation", TYPE_INT_DEC, 0),  # landscape = 0
    ])
    b.start(None, "intent-filter", [])
    b.start(None, "action", [
        (ANDROID_NS, "name", TYPE_STRING, 0, "android.intent.action.MAIN"),
    ])
    b.end(None, "action")
    b.start(None, "category", [
        (ANDROID_NS, "name", TYPE_STRING, 0, "android.intent.category.LAUNCHER"),
    ])
    b.end(None, "category")
    b.end(None, "intent-filter")
    b.end(None, "activity")
    b.end(None, "application")
    b.end(None, "manifest")
    return b.build()
