#!/usr/bin/env python3
"""Remove near-white background from a PNG (flood fill from borders), pure stdlib."""
import sys, zlib, struct
from collections import deque

def read_png(path):
    data = open(path, 'rb').read()
    assert data[:8] == b'\x89PNG\r\n\x1a\n', 'not a png'
    pos = 8
    idat = b''
    w = h = bitdepth = colortype = None
    while pos < len(data):
        length = struct.unpack('>I', data[pos:pos+4])[0]
        ctype = data[pos+4:pos+8]
        chunk = data[pos+8:pos+8+length]
        if ctype == b'IHDR':
            w, h, bitdepth, colortype, comp, filt, interlace = struct.unpack('>IIBBBBB', chunk)
            assert bitdepth == 8 and interlace == 0, f'unsupported bitdepth={bitdepth} interlace={interlace}'
            assert colortype in (2, 6), f'unsupported colortype={colortype}'
        elif ctype == b'IDAT':
            idat += chunk
        elif ctype == b'IEND':
            break
        pos += 12 + length
    channels = 4 if colortype == 6 else 3
    raw = zlib.decompress(idat)
    stride = w * channels
    # unfilter
    out = bytearray(h * stride)
    prev = bytearray(stride)
    p = 0
    for y in range(h):
        f = raw[p]; p += 1
        line = bytearray(raw[p:p+stride]); p += stride
        if f == 1:
            for i in range(channels, stride):
                line[i] = (line[i] + line[i-channels]) & 0xFF
        elif f == 2:
            for i in range(stride):
                line[i] = (line[i] + prev[i]) & 0xFF
        elif f == 3:
            for i in range(stride):
                a = line[i-channels] if i >= channels else 0
                line[i] = (line[i] + ((a + prev[i]) >> 1)) & 0xFF
        elif f == 4:
            for i in range(stride):
                a = line[i-channels] if i >= channels else 0
                b = prev[i]
                c = prev[i-channels] if i >= channels else 0
                pa, pb, pc = abs(b - c), abs(a - c), abs(a + b - 2*c)
                pr = a if (pa <= pb and pa <= pc) else (b if pb <= pc else c)
                line[i] = (line[i] + pr) & 0xFF
        out[y*stride:(y+1)*stride] = line
        prev = line
    return w, h, channels, out

def write_png(path, w, h, rgba):
    def chunk(ctype, payload):
        c = struct.pack('>I', len(payload)) + ctype + payload
        c += struct.pack('>I', zlib.crc32(ctype + payload) & 0xFFFFFFFF)
        return c
    ihdr = struct.pack('>IIBBBBB', w, h, 8, 6, 0, 0, 0)
    raw = b''.join(b'\x00' + bytes(rgba[y*w*4:(y+1)*w*4]) for y in range(h))
    idat = zlib.compress(raw, 9)
    open(path, 'wb').write(b'\x89PNG\r\n\x1a\n' + chunk(b'IHDR', ihdr) + chunk(b'IDAT', idat) + chunk(b'IEND', b''))

def main(src, dst, tol=40):
    w, h, ch, px = read_png(src)
    # convert to RGBA
    rgba = bytearray(w * h * 4)
    for i in range(w * h):
        r, g, b = px[i*ch], px[i*ch+1], px[i*ch+2]
        a = px[i*ch+3] if ch == 4 else 255
        rgba[i*4:i*4+4] = bytes((r, g, b, a))

    # background color = average of 4 corners
    corners = [(0, 0), (w-1, 0), (0, h-1), (w-1, h-1)]
    br = bg = bb = 0
    for x, y in corners:
        o = (y*w + x) * 4
        br += rgba[o]; bg += rgba[o+1]; bb += rgba[o+2]
    br, bg, bb = br // 4, bg // 4, bb // 4

    seen = bytearray(w * h)
    dq = deque()
    for x in range(w):
        for y in (0, h-1):
            dq.append(y*w + x)
    for y in range(h):
        for x in (0, w-1):
            dq.append(y*w + x)
    for idx in dq:
        seen[idx] = 1

    def near(idx):
        o = idx * 4
        dr, dg, db = rgba[o]-br, rgba[o+1]-bg, rgba[o+2]-bb
        return dr*dr + dg*dg + db*db <= tol*tol

    while dq:
        idx = dq.popleft()
        if not near(idx):
            continue
        rgba[idx*4+3] = 0
        x, y = idx % w, idx // w
        for nx, ny in ((x-1, y), (x+1, y), (x, y-1), (x, y+1)):
            if 0 <= nx < w and 0 <= ny < h:
                n = ny*w + nx
                if not seen[n]:
                    seen[n] = 1
                    dq.append(n)

    write_png(dst, w, h, rgba)
    print(f'ok: {dst}')

if __name__ == '__main__':
    main(sys.argv[1], sys.argv[2], int(sys.argv[3]) if len(sys.argv) > 3 else 40)
