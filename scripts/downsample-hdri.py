"""Halve Saltwake HDRIs so phones and slow links download less sky."""
from pathlib import Path
import math
import struct

ROOT = Path("/workspace/src/adventure/public/assets/hdri")


def read_hdr(path: Path):
    data = path.read_bytes()
    header_end = data.find(b"\n\n")
    if header_end < 0:
        raise SystemExit(f"bad hdr header {path}")
    rest = data[header_end + 2 :]
    nl = rest.find(b"\n")
    dims = rest[:nl].decode().split()
    # -Y H +X W
    height = int(dims[1])
    width = int(dims[3])
    raw = rest[nl + 1 :]
    pixels = []
    i = 0
    for _y in range(height):
        if i + 4 <= len(raw) and raw[i] == 2 and raw[i + 1] == 2 and ((raw[i + 2] << 8) | raw[i + 3]) == width:
            i += 4
            channels = [bytearray(width) for _ in range(4)]
            for c in range(4):
                x = 0
                while x < width:
                    count = raw[i]
                    i += 1
                    if count > 128:
                        run = count - 128
                        val = raw[i]
                        i += 1
                        for _ in range(run):
                            channels[c][x] = val
                            x += 1
                    else:
                        for _ in range(count):
                            channels[c][x] = raw[i]
                            i += 1
                            x += 1
            for x in range(width):
                pixels.append((channels[0][x], channels[1][x], channels[2][x], channels[3][x]))
        else:
            for _x in range(width):
                pixels.append(tuple(raw[i : i + 4]))
                i += 4
    return width, height, pixels


def write_hdr(path: Path, width: int, height: int, pixels) -> None:
    out = bytearray()
    out += b"#?RADIANCE\nFORMAT=32-bit_rle_rgbe\n\n"
    out += f"-Y {height} +X {width}\n".encode()
    for y in range(height):
        row = pixels[y * width : (y + 1) * width]
        out += bytes((2, 2, (width >> 8) & 255, width & 255))
        for c in range(4):
            vals = [p[c] for p in row]
            x = 0
            while x < width:
                run = 1
                while x + run < width and vals[x + run] == vals[x] and run < 127:
                    run += 1
                if run >= 4:
                    out += bytes((128 + run, vals[x]))
                    x += run
                else:
                    start = x
                    x += 1
                    while x < width and x - start < 128:
                        look = 1
                        while x + look < width and vals[x + look] == vals[x] and look < 127:
                            look += 1
                        if look >= 4:
                            break
                        x += 1
                    chunk = vals[start:x]
                    out += bytes((len(chunk), *chunk))
    path.write_bytes(out)


def half(width, height, pixels):
    nw, nh = width // 2, height // 2
    out = []
    for y in range(nh):
        for x in range(nw):
            acc = [0, 0, 0, 0]
            for oy in (0, 1):
                for ox in (0, 1):
                    p = pixels[(y * 2 + oy) * width + (x * 2 + ox)]
                    for c in range(4):
                        acc[c] += p[c]
            out.append(tuple(v // 4 for v in acc))
    return nw, nh, out


def main() -> None:
    for path in sorted(ROOT.glob("*.hdr")):
        width, height, pixels = read_hdr(path)
        if width <= 512:
            print(path.name, "already", width, height)
            continue
        nw, nh, small = half(width, height, pixels)
        write_hdr(path, nw, nh, small)
        print(path.name, width, "->", nw, path.stat().st_size)


if __name__ == "__main__":
    main()
