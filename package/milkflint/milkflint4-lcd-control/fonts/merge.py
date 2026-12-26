#!/usr/bin/env python3
"""Add letters to an LVGL font without touching the ones it has.

  merge.py <font of ucode-mod-lvgl> <output of lv_font_conv> <out>

ucode-mod-lvgl's Inter faces have ASCII and a few signs. Those glyphs, and the
line height, stay as they are, so no page of the panel moves. The other glyphs
come from the second font. See make.sh.
"""
import struct
import sys


def tables(data):
    out, at = {}, 0
    while at < len(data):
        size, tag = struct.unpack_from("<I4s", data, at)
        if size < 8:
            raise SystemExit("not an LVGL font")
        out[tag.decode()] = data[at : at + size]
        at += size
    return out


def bits(data, at, count):
    value = int.from_bytes(data[at // 8 : (at + count + 7) // 8], "big")
    return (value >> (-(at + count) % 8)) & ((1 << count) - 1)


def signed(value, count):
    return value - (1 << count) if value >> (count - 1) else value


def read(path):
    """The header, and for each character (advance in 1/16 px, x, y, w, h, pixels)."""
    t = tables(open(path, "rb").read())
    head = t["head"]
    loc_long, _, advance_16, bpp, xy, wh, adv, packed = struct.unpack_from("<8B", head, 34)
    assert bpp == 4 and packed == 0, path
    cmap = t["cmap"]
    ids = {}
    for n in range(struct.unpack_from("<I", cmap, 8)[0]):
        off, start, length, first, count, kind = struct.unpack_from("<IIHHHB", cmap, 12 + 16 * n)
        if kind == 2:  # every code of the range, in order
            ids.update({start + i: first + i for i in range(length)})
        elif kind == 0:  # every code of the range, each with its own offset
            ids.update({start + i: first + cmap[off + i] for i in range(length) if i == 0 or cmap[off + i]})
        elif kind in (1, 3):
            codes = struct.unpack_from(f"<{count}H", cmap, off)
            gids = struct.unpack_from(f"<{count}H", cmap, off + 2 * count) if kind == 1 else range(count)
            ids.update({start + c: first + g for c, g in zip(codes, gids)})
    loc, glyf = t["loca"], t["glyf"]
    total = struct.unpack_from("<I", loc, 8)[0]
    offsets = struct.unpack_from(f"<{total}{'I' if loc_long else 'H'}", loc, 12)
    out = {}
    for code, gid in ids.items():
        at = offsets[gid] * 8
        fields = []
        for size in (adv, xy, xy, wh, wh):
            fields.append(bits(glyf, at, size))
            at += size
        a, x, y, w, h = fields
        pixels = [bits(glyf, at + 4 * i, 4) for i in range(w * h)]
        out[code] = (a if advance_16 else a * 16, signed(x, xy), signed(y, xy), w, h, pixels)
    return head, out


def table(tag, body):
    body += b"\0" * (-len(body) % 4)
    return struct.pack("<I4s", len(body) + 8, tag) + body


def main():
    old, new, target = sys.argv[1:]
    head, glyphs = read(old)
    # 32 bit offsets, advances in 1/16 px, 4 bpp, whole bytes, not packed
    assert tuple(head[34:42]) == (1, 0, 1, 4, 8, 8, 16, 0), old
    for code, glyph in read(new)[1].items():
        glyphs.setdefault(code, glyph)
    codes = sorted(glyphs)
    offsets, glyf = [8], b"\0" * 6  # glyph 0 is "missing"
    for code in codes:
        a, x, y, w, h, pixels = glyphs[code]
        offsets.append(8 + len(glyf))
        pixels = pixels + [0] * (len(pixels) % 2)
        glyf += struct.pack(">HbbBB", a, x, y, w, h)
        glyf += bytes(p << 4 | q for p, q in zip(pixels[::2], pixels[1::2]))
    cmap = struct.pack("<IIIHHHBB", 1, 28, codes[0], codes[-1] - codes[0] + 1, 1, len(codes), 3, 0)
    cmap += struct.pack(f"<{len(codes)}H", *(c - codes[0] for c in codes))
    with open(target, "wb") as f:
        f.write(head)
        f.write(table(b"cmap", cmap))
        f.write(table(b"loca", struct.pack(f"<I{len(offsets)}I", len(offsets), *offsets)))
        f.write(table(b"glyf", glyf))
    again = read(target)[1]
    assert again == glyphs, "the written font reads back differently"
    print(f"{target}: {len(codes)} characters")


if __name__ == "__main__":
    main()
