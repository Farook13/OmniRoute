"""Minimal Dalvik DEX writer — produces classes.dex with one launcher
Activity (com.nightfall.app.WebActivity) that opens the bundled game in a
JavaScript-enabled WebView.

Structure per https://source.android.com/docs/core/runtime/dex-format
(mirrored in aosp-mirror/platform_dalvik docs). Instruction encodings per
Dalvik bytecode reference (formats 10x/11x/11n/21c/21s/35c).
"""
import hashlib
import struct
import zlib

# ---- opcodes used ----
OP_RETURN_VOID = 0x0E
OP_MOVE_RESULT_OBJECT = 0x0C
OP_CONST_4 = 0x12
OP_CONST_16 = 0x13
OP_CONST_STRING = 0x1A
OP_NEW_INSTANCE = 0x22
OP_INVOKE_VIRTUAL = 0x6E
OP_INVOKE_SUPER = 0x6F
OP_INVOKE_DIRECT = 0x70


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


def _mutf8(s: str) -> bytes:
    """string_data_item: uleb128(utf16_len) mutf8(bytes) 0x00. ASCII-only inputs."""
    data = s.encode("utf-8")
    assert b"\x00" not in data
    return _uleb128(len(s)) + data + b"\x00"


# ---- instruction encoders ----
def i10x(op):
    return [_u16(op)]


def i11x(op, aa):
    return [_u16((aa << 8) | op)]


def i11n(op, a, literal):
    """const/4 vA, #+B — B is a signed 4-bit literal."""
    assert -8 <= literal <= 7
    return [_u16(((literal & 0xF) << 12) | (a << 8) | op)]


def i21c(op, aa, idx):
    return [_u16((aa << 8) | op), _u16(idx)]


def i21s(op, aa, literal):
    """const/16 vAA, #+BBBB"""
    return [_u16((aa << 8) | op), _u16(literal)]


def i35c(op, regs, idx):
    """invoke-xxx {vC, vD, vE, vF, vG}, meth@BBBB"""
    assert 1 <= len(regs) <= 5
    a = len(regs)
    c = regs[0]
    d = regs[1] if len(regs) > 1 else 0
    e = regs[2] if len(regs) > 2 else 0
    f = regs[3] if len(regs) > 3 else 0
    g = regs[4] if len(regs) > 4 else 0
    return [
        _u16((a << 12) | (g << 8) | op),
        _u16(idx),
        _u16((f << 12) | (e << 8) | (d << 4) | c),
    ]


def flatten(insns):
    return b"".join(insns)


def shorty(ret_desc, params):
    def first(d):
        return "L" if d.startswith(("L", "[")) else d

    return first(ret_desc) + "".join(first(p) for p in params)


class DexWriter:
    def __init__(self):
        self.class_desc = "Lcom/nightfall/app/WebActivity;"
        self.super_desc = "Landroid/app/Activity;"

        # methods WITH code: (class, name, ret, params, access, direct?)
        coded = [
            (self.class_desc, "<init>", "V", [], 0x10001, True),
            (self.class_desc, "onCreate", "V", ["Landroid/os/Bundle;"], 0x4, False),
        ]
        # referenced methods (no code)
        referenced = [
            (self.super_desc, "<init>", "V", []),
            (self.super_desc, "onCreate", "V", ["Landroid/os/Bundle;"]),
            ("Landroid/webkit/WebView;", "<init>", "V", ["Landroid/content/Context;"]),
            ("Landroid/webkit/WebView;", "getSettings", "Landroid/webkit/WebSettings;", []),
            ("Landroid/webkit/WebView;", "loadUrl", "V", ["Ljava/lang/String;"]),
            ("Landroid/webkit/WebSettings;", "setJavaScriptEnabled", "V", ["Z"]),
            (self.super_desc, "setContentView", "V", ["Landroid/view/View;"]),
            (self.super_desc, "getWindow", "Landroid/view/Window;", []),
            ("Landroid/view/Window;", "addFlags", "V", ["I"]),
        ]
        self.coded = coded
        self.referenced = referenced

        # ---- strings ----
        strings = set()
        for cls, name, ret, params in [(m[0], m[1], m[2], m[3]) for m in coded] + referenced:
            strings.add(cls)
            strings.add(name)
            strings.add(ret)
            strings.update(params)
            strings.add("(" + "".join(params) + ")" + ret)
            strings.add(shorty(ret, params))
        strings.add("file:///android_asset/index.html")
        self.strings = sorted(strings, key=lambda s: s.encode("utf-16-le"))

        # ---- types (descriptors) ----
        type_descs = set()
        for cls, name, ret, params in [(m[0], m[1], m[2], m[3]) for m in coded] + referenced:
            type_descs.add(cls)
            type_descs.add(ret)
            type_descs.update(params)
        self.types = sorted(type_descs, key=lambda d: self.strings.index(d))

        # ---- protos ----
        proto_set = {}
        for cls, name, ret, params in [(m[0], m[1], m[2], m[3]) for m in coded] + referenced:
            proto_set[(ret, tuple(params))] = True
        self.protos = sorted(
            proto_set.keys(),
            key=lambda kp: (self.types.index(kp[0]), tuple(self.types.index(p) for p in kp[1])),
        )

        # ---- method ids ----
        method_set = {}
        for m in coded:
            method_set[(m[0], m[1], (m[2], tuple(m[3])))] = True
        for r in referenced:
            method_set[(r[0], r[1], (r[2], tuple(r[3])))] = True
        self.method_ids = sorted(
            method_set.keys(),
            key=lambda k: (
                self.types.index(k[0]),
                self.strings.index(k[1]),
                self.protos.index(k[2]),
            ),
        )

    def _sid(self, s):
        return self.strings.index(s)

    def _tid(self, d):
        return self.types.index(d)

    def _mid(self, cls, name, ret, params):
        return self.method_ids.index((cls, name, (ret, tuple(params))))

    @staticmethod
    def _code_item(registers, ins, outs, insns: bytes) -> bytes:
        assert len(insns) % 2 == 0
        return (
            _u16(registers)
            + _u16(ins)
            + _u16(outs)
            + _u16(0)  # tries_size
            + _u32(0)  # debug_info_off
            + _u32(len(insns) // 2)
            + insns
        )

    def build(self) -> bytes:
        class_idx = self._tid(self.class_desc)
        super_idx = self._tid(self.super_desc)

        # ---- bytecode ----
        ctor_insns = flatten(
            i35c(OP_INVOKE_DIRECT, [0], self._mid(self.super_desc, "<init>", "V", []))
            + i10x(OP_RETURN_VOID)
        )
        mid_act_oncreate = self._mid(self.super_desc, "onCreate", "V", ["Landroid/os/Bundle;"])
        mid_wv_init = self._mid("Landroid/webkit/WebView;", "<init>", "V", ["Landroid/content/Context;"])
        mid_getsettings = self._mid(
            "Landroid/webkit/WebView;", "getSettings", "Landroid/webkit/WebSettings;", []
        )
        mid_setjs = self._mid("Landroid/webkit/WebSettings;", "setJavaScriptEnabled", "V", ["Z"])
        mid_setcontent = self._mid(self.super_desc, "setContentView", "V", ["Landroid/view/View;"])
        mid_getwindow = self._mid(self.super_desc, "getWindow", "Landroid/view/Window;", [])
        mid_addflags = self._mid("Landroid/view/Window;", "addFlags", "V", ["I"])
        mid_loadurl = self._mid("Landroid/webkit/WebView;", "loadUrl", "V", ["Ljava/lang/String;"])
        url_sid = self._sid("file:///android_asset/index.html")
        t_webview = self._tid("Landroid/webkit/WebView;")

        # onCreate register map: v0=WebView v1=tmp v2=int v3=str v4=this v5=Bundle
        oncreate_insns = flatten(
            i35c(OP_INVOKE_SUPER, [4, 5], mid_act_oncreate)   # super.onCreate(bundle)
            + i21c(OP_NEW_INSTANCE, 0, t_webview)              # v0 = new WebView(this)
            + i35c(OP_INVOKE_DIRECT, [0, 4], mid_wv_init)      # WebView.<init>(context)
            + i35c(OP_INVOKE_VIRTUAL, [0], mid_getsettings)    # getSettings()
            + i11x(OP_MOVE_RESULT_OBJECT, 1)
            + i11n(OP_CONST_4, 2, 1)                           # true
            + i35c(OP_INVOKE_VIRTUAL, [1, 2], mid_setjs)       # setJavaScriptEnabled(true)
            + i35c(OP_INVOKE_VIRTUAL, [4, 0], mid_setcontent)  # setContentView(web)
            + i35c(OP_INVOKE_VIRTUAL, [4], mid_getwindow)      # getWindow()
            + i11x(OP_MOVE_RESULT_OBJECT, 1)
            + i21s(OP_CONST_16, 2, 0x80)                       # FLAG_KEEP_SCREEN_ON
            + i35c(OP_INVOKE_VIRTUAL, [1, 2], mid_addflags)
            + i21c(OP_CONST_STRING, 3, url_sid)
            + i35c(OP_INVOKE_VIRTUAL, [0, 3], mid_loadurl)     # loadUrl(asset url)
            + i10x(OP_RETURN_VOID)
        )

        # ---- data section ----
        data = bytearray()

        string_data_off = {}
        for s in self.strings:
            string_data_off[s] = len(data)
            data += _mutf8(s)

        def align4():
            while len(data) % 4:
                data.append(0)

        type_list_off = {}
        for ret, params in self.protos:
            if not params:
                continue
            align4()
            off = len(data)
            data += _u32(len(params))
            for p in params:
                data += _u16(self._tid(p))
            if len(params) % 2:
                data += _u16(0)
            type_list_off[(ret, params)] = off

        align4()
        ctor_code_off = len(data)
        data += self._code_item(1, 1, 1, ctor_insns)
        align4()
        oncreate_code_off = len(data)
        data += self._code_item(6, 2, 2, oncreate_insns)

        # ---- table layout (needed here: class_data stores absolute code_offs) ----
        header_size = 0x70
        string_ids_off = header_size
        type_ids_off = string_ids_off + 4 * len(self.strings)
        proto_ids_off = type_ids_off + 4 * len(self.types)
        method_ids_off = proto_ids_off + 12 * len(self.protos)
        class_defs_off = method_ids_off + 8 * len(self.method_ids)
        data_off = class_defs_off + 32  # one class_def

        def shifted(off):
            return data_off + off

        # class_data_item — method_idx_diff relative to previous entry in list,
        # absolute (from zero) for the first entry of each list.
        mid_ctor = self._mid(self.class_desc, "<init>", "V", [])
        mid_oncreate = self._mid(self.class_desc, "onCreate", "V", ["Landroid/os/Bundle;"])
        class_data = (
            _uleb128(0)  # static_fields_size
            + _uleb128(0)  # instance_fields_size
            + _uleb128(1)  # direct_methods_size
            + _uleb128(1)  # virtual_methods_size
            + _uleb128(mid_ctor)
            + _uleb128(0x10001)  # public | constructor
            + _uleb128(data_off + ctor_code_off)  # absolute file offset
            + _uleb128(mid_oncreate)
            + _uleb128(0x4)  # protected
            + _uleb128(data_off + oncreate_code_off)  # absolute file offset
        )
        class_data_off = len(data)
        data += class_data

        while len(data) % 4:
            data.append(0)
        map_off_placeholder = len(data)  # map_list goes here (file offset = data_off + this)

        string_ids = b"".join(_u32(shifted(string_data_off[s])) for s in self.strings)
        type_ids = b"".join(_u32(self._sid(d)) for d in self.types)
        proto_ids = b""
        for ret, params in self.protos:
            sh = shorty(ret, params)
            tlist = type_list_off.get((ret, params))
            proto_ids += (
                _u32(self._sid(sh))
                + _u32(self._tid(ret))
                + _u32(shifted(tlist) if tlist is not None else 0)
            )
        method_ids = b""
        for cls, name, pk in self.method_ids:
            # method_id_item: class_idx (u16), proto_idx (u16), name_idx (u32)
            method_ids += (
                _u16(self._tid(cls))
                + _u16(self.protos.index(pk))
                + _u32(self._sid(name))
            )
        class_def = (
            _u32(class_idx)
            + _u32(0x1)  # public
            + _u32(super_idx)
            + _u32(0)  # interfaces_off
            + _u32(0xFFFFFFFF)  # source_file_idx (NO_INDEX)
            + _u32(0)  # annotations_off
            + _u32(shifted(class_data_off))
            + _u32(0)  # static_values_off
        )

        # ---- map_list (offsets absolute, entries ordered by offset) ----
        map_off = data_off + map_off_placeholder
        map_entries = [
            (0x0000, 1, 0),  # header_item
            (0x0001, len(self.strings), string_ids_off),
            (0x0002, len(self.types), type_ids_off),
            (0x0003, len(self.protos), proto_ids_off),
            (0x0005, len(self.method_ids), method_ids_off),
            (0x0006, 1, class_defs_off),
            (0x2002, len(self.strings), shifted(string_data_off[self.strings[0]])),
        ]
        if type_list_off:
            map_entries.append((0x1001, len(type_list_off), shifted(min(type_list_off.values()))))
        map_entries.append((0x2001, 2, shifted(ctor_code_off)))
        map_entries.append((0x2000, 1, shifted(class_data_off)))
        map_entries.sort(key=lambda e: (e[2], e[0]))
        map_entries.append((0x1000, 1, map_off))  # map_list itself (TYPE_MAP_LIST=0x1000)

        map_blob = _u32(len(map_entries)) + b"".join(
            _u16(t) + _u16(0) + _u32(sz) + _u32(off) for t, sz, off in map_entries
        )

        data_final = bytes(data) + map_blob
        file_size = data_off + len(data_final)

        header = (
            b"dex\n035\x00"
            + _u32(0)  # checksum (patched below)
            + b"\x00" * 20  # sha1 signature (patched below)
            + _u32(file_size)
            + _u32(header_size)
            + _u32(0x12345678)  # endian_tag
            + _u32(0)  # link_size
            + _u32(0)  # link_off
            + _u32(map_off)
            + _u32(len(self.strings)) + _u32(string_ids_off)
            + _u32(len(self.types)) + _u32(type_ids_off)
            + _u32(len(self.protos)) + _u32(proto_ids_off)
            + _u32(0) + _u32(0)  # field_ids_size/off (none)
            + _u32(len(self.method_ids)) + _u32(method_ids_off)
            + _u32(1) + _u32(class_defs_off)
            + _u32(len(data_final)) + _u32(data_off)
        )
        assert len(header) == header_size, len(header)

        out = bytearray(
            header + string_ids + type_ids + proto_ids + method_ids + class_def + data_final
        )

        # signature = sha1(bytes[32:]); checksum = adler32(bytes[12:])
        out[12:32] = hashlib.sha1(out[32:]).digest()
        struct.pack_into("<I", out, 8, zlib.adler32(bytes(out[12:])) & 0xFFFFFFFF)
        return bytes(out)


def build_webactivity_dex() -> bytes:
    return DexWriter().build()
