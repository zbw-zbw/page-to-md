#!/usr/bin/env python3
"""Render a crisp 16px icon: emerald gradient rounded square + bold white doc with arrow cutout."""
import struct, zlib, os

SIZE = 16
SS = 12  # supersampling

def lerp(a, b, t):
    return tuple(a[i] + (b[i] - a[i]) * t for i in range(3))

C_TOP = (0x34, 0xD3, 0x99)   # #34D399
C_BOT = (0x04, 0x78, 0x57)   # #047857

def in_rounded(x, y, cx, cy, hx, hy, r):
    qx = abs(x - cx) - (hx - r)
    qy = abs(y - cy) - (hy - r)
    ax, ay = max(qx, 0), max(qy, 0)
    return (ax * ax + ay * ay) ** 0.5 - r if (qx > 0 or qy > 0) else max(qx, qy)

def sample(u, v):
    """Return (r,g,b,a) for unit coords u,v in [0,1)."""
    # background rounded square
    if in_rounded(u, v, 0.5, 0.5, 0.5, 0.5, 0.235) > 0:
        return (0, 0, 0, 0)
    bg = lerp(C_TOP, C_BOT, (u + v) / 2)

    # white document silhouette
    if in_rounded(u, v, 0.5, 0.505, 0.235, 0.315, 0.10) > 0:
        return (*bg, 255)
    # folded corner cut (top-right diagonal)
    if (u - 0.60) + (0.30 - v) > 0.155:
        return (*bg, 255)
    # arrow cutout: shaft + down head
    if abs(u - 0.5) < 0.048 and 0.36 < v < 0.56:
        return (*bg, 255)
    if 0.52 < v < 0.72:
        half = 0.19 * (0.72 - v) / 0.20
        if abs(u - 0.5) < half:
            return (*bg, 255)
    return (255, 255, 255, 255)

def main():
    px = bytearray(SIZE * SIZE * 4)
    for y in range(SIZE):
        for x in range(SIZE):
            ar = ag = ab = aa = 0
            for sy in range(SS):
                for sx in range(SS):
                    u = (x + (sx + 0.5) / SS) / SIZE
                    v = (y + (sy + 0.5) / SS) / SIZE
                    r, g, b, a = sample(u, v)
                    ar += r; ag += g; ab += b; aa += a
            n = SS * SS
            o = (y * SIZE + x) * 4
            px[o:o+4] = bytes((round(ar / n), round(ag / n), round(ab / n), round(aa / n)))

    def chunk(ctype, payload):
        c = struct.pack('>I', len(payload)) + ctype + payload
        return c + struct.pack('>I', zlib.crc32(ctype + payload) & 0xFFFFFFFF)

    ihdr = struct.pack('>IIBBBBB', SIZE, SIZE, 8, 6, 0, 0, 0)
    raw = b''.join(b'\x00' + bytes(px[y*SIZE*4:(y+1)*SIZE*4]) for y in range(SIZE))
    png = b'\x89PNG\r\n\x1a\n' + chunk(b'IHDR', ihdr) + chunk(b'IDAT', zlib.compress(raw, 9)) + chunk(b'IEND', b'')
    out = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'icons', 'icon16.png')
    open(out, 'wb').write(png)
    print('icon16 rendered ->', os.path.normpath(out))

main()
