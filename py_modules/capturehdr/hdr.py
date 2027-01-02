"""HDR pictures made from a PQ capture: its brightness, 16 bit PQ PNG and gain map JPG.

The gain map JPG is made by libultrahdr's ultrahdr_app, taken from the plugin's bin/ and lib/ folders or from
the system. Without it an HDR screen's JPG is the tone mapped SDR picture alone.
"""
from __future__ import annotations

import array
import heapq
import os
import shutil
import struct
import zlib
from typing import Dict, Tuple

from . import convert, icc
from .errors import Failure

PLUGIN = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
SDR_WHITE_NITS = 203  # BT.2408: what a gain map counts its boost from
LIMITED = 10000  # of a sharpened picture, one pixel in this many is brought down to the rest


def tool() -> str:
    bundled = os.path.join(PLUGIN, "bin", "ultrahdr_app")
    return bundled if os.path.isfile(bundled) else shutil.which("ultrahdr_app") or ""


def _run_tool(arguments: list) -> None:
    env = convert.environment()
    env["LD_LIBRARY_PATH"] = os.pathsep.join(filter(None, [os.path.join(PLUGIN, "lib"), env.get("LD_LIBRARY_PATH")]))
    convert.run([tool(), *arguments], env=env)


def grid(nits: int) -> bytes:
    """A 16 bit PQ PNG holding a grid of 65 steps of each color, for reading a tone mapping off it: the 65 slices
    of blue, 9 in a row, red across and green down in each. `nits` is the light level it says it has."""
    side, across, down = 65, 9, 8
    step = [struct.pack(">H", (i * 65535 + 32) // 64) for i in range(side)]
    black = b"\0" * 6 * side
    rows = []
    for row in range(down):
        for g in range(side):
            line = [b"\0"]  # no filter
            for column in range(across):
                b = row * across + column
                line.append(b"".join(step[r] + step[g] + step[b] for r in range(side)) if b < side else black)
            rows.append(b"".join(line))
    header = struct.pack(">IIBBBBB", across * side, down * side, 16, 2, 0, 0, 0)
    data = b"\x89PNG\r\n\x1a\n" + convert.png_chunk(b"IHDR", header)
    data += convert.png_chunk(b"IDAT", zlib.compress(b"".join(rows), 1)) + convert.png_chunk(b"IEND", b"")
    return _tagged(data, (nits, max(1, nits // 5)), {})


def decode(source: str, table: str, wide: str, work: str, direct: bool = False, limit: bool = False) -> Tuple[int, int]:
    """Decodes a PQ capture once, through the color table if one is in use, to the 16 bit PNG every output is
    made from. Returns its highest and average luminance in nits, which are written into the PNG. `direct` says
    the source is the screen's buffer, saved as it is: avifdec decodes that, twice as fast. `limit` says the picture
    is sharpened: its few brightest pixels are brought down (see _limit_peaks)."""
    if direct:
        convert.decode_avif(source, wide, 16)
        convert.rewrite(wide, _untagged)
        return _with_light(wide, limit)
    chain = "format=rgb48be"
    if table:
        cube = os.path.join(work, "look.cube")  # a path that needs no escaping inside ffmpeg's filter
        shutil.copyfile(table, cube)
        # The result is kept at the capture's 10 bits.
        rounded = "round(val*1023/65535)*65535/1023"
        chain += ",lut3d=file='%s':interp=tetrahedral,format=gbrp16le" % cube
        chain += ",lutrgb=r='%s':g='%s':b='%s',format=rgb48be" % (rounded, rounded, rounded)
    convert.save_picture(source, wide, "-vf", chain, "-compression_level", "0")
    return _with_light(wide, limit)


def _with_light(wide: str, limit: bool) -> Tuple[int, int]:
    """Measures a decoded PQ picture and writes its light level into it."""
    light = _limit_peaks(wide) if limit else measure(wide)
    convert.rewrite(wide, lambda data: _tagged(data, light, {}))
    return light


def tag_screen(source: str, out: str, work: str) -> None:
    """A capture of the screen's buffer of an SDR screen as an AVIF that says it is sRGB, lossless."""
    flat = os.path.join(work, "screen.png")
    convert.decode_avif(source, flat, 16)
    convert.rewrite(flat, _untagged)
    convert.run(["avifenc", "--lossless", "-d", "10", "--cicp", "1/13/0", flat, out])


def _untagged(data: bytes) -> bytes:
    """The PNG without anything that says what its colors are."""
    out, at = bytearray(data[:8]), 8
    while at < len(data):
        end = at + 12 + struct.unpack_from(">I", data, at)[0]
        if data[at + 4 : at + 8] not in (b"iCCP", b"sRGB", b"gAMA", b"cHRM", b"cICP", b"cLLI"):
            out += data[at:end]
        at = end
    return bytes(out)


def _linear() -> str:
    """ffmpeg's expression for a 16 bit PQ value as linear light, 65535 being 10000 nits."""
    encoded = "pow(val/65535,1/78.84375)"
    return "65535*pow(max(%s-0.8359375,0)/(18.8515625-18.6875*%s),1/0.1593017578125)" % (encoded, encoded)


def _luminance(source: str) -> array.array:
    """The linear luminance of each pixel of a PQ BT.2020 picture, 65535 being 10000 nits."""
    curve = _linear()
    chain = "format=gbrp16le,lutrgb=r='%s':g='%s':b='%s'," % (curve, curve, curve)
    chain += "colorchannelmixer=rr=0.2627:rg=0.6780:rb=0.0593,extractplanes=r"
    raw = convert.ffmpeg(source, "-vf", chain, "-frames:v", "1", "-f", "rawvideo", "-pix_fmt", "gray16le", "-")
    return array.array("H", raw)


def _light(peak: float, average: float) -> Tuple[int, int]:
    nits = 10000 / 65535
    return max(1, round(peak * nits)), max(1, round(average * nits))


def measure(source: str) -> Tuple[int, int]:
    """The highest and the average luminance of a PQ BT.2020 picture, in nits."""
    values = _luminance(source)
    return _light(max(values), sum(values) / len(values))


def _from_pq(value: int) -> float:
    encoded = (value / 65535) ** (1 / 78.84375)
    return (max(encoded - 0.8359375, 0.0) / (18.8515625 - 18.6875 * encoded)) ** (1 / 0.1593017578125)


def _to_pq(linear: float) -> int:
    """The 16 bit value of a capture's 10 bit step, 1.0 being 10000 nits."""
    powered = linear ** 0.1593017578125
    encoded = ((0.8359375 + 18.8515625 * powered) / (1 + 18.6875 * powered)) ** 78.84375
    return round(round(encoded * 1023) * 65535 / 1023)


def _write_rgb48(path: str, pixels: array.array, width: int, height: int) -> None:
    """A 16 bit PNG, uncompressed, of pixels in the machine's little-endian order, which are used up."""
    pixels.byteswap()
    data, stride = memoryview(pixels.tobytes()), width * 6
    rows = b"".join(b"\0" + data[at : at + stride] for at in range(0, stride * height, stride))  # no filter
    header = struct.pack(">IIBBBBB", width, height, 16, 2, 0, 0, 0)
    with open(path, "wb") as handle:
        handle.write(b"\x89PNG\r\n\x1a\n" + convert.png_chunk(b"IHDR", header))
        handle.write(convert.png_chunk(b"IDAT", zlib.compress(rows, 0)) + convert.png_chunk(b"IEND", b""))


def _limit_peaks(wide: str) -> Tuple[int, int]:
    """Brings the brightest pixels of a sharpened picture, one in LIMITED, down to the luminance of the brightest of
    the rest, each color by the same share. Returns the light level of the result."""
    values = _luminance(wide)
    top = heapq.nlargest(len(values) // LIMITED + 1, values)[-1]
    over = [at for at, value in enumerate(values) if value > top]
    if over:
        raw = convert.ffmpeg(wide, "-frames:v", "1", "-f", "rawvideo", "-pix_fmt", "rgb48le", "-")
        pixels = array.array("H", raw)
        for at in over:
            share = top / values[at]
            for channel in range(at * 3, at * 3 + 3):
                pixels[channel] = _to_pq(_from_pq(pixels[channel]) * share)
        _write_rgb48(wide, pixels, *convert.png_size(wide))
    return _light(top, (sum(values) - sum(values[at] - top for at in over)) / len(values))


def _tagged(data: bytes, light: Tuple[int, int], fields: Dict[str, str]) -> bytes:
    """The PNG marked as PQ BT.2020, with its light level and the text fields."""
    added = convert.png_chunk(b"cICP", bytes([9, 16, 0, 1]))
    added += convert.png_chunk(b"cLLI", struct.pack(">II", light[0] * 10000, light[1] * 10000)) + convert.png_text(fields)
    out, at = bytearray(data[:8]), 8  # a picture has thousands of chunks
    while at < len(data):
        end = at + 12 + struct.unpack_from(">I", data, at)[0]
        kind = data[at + 4 : at + 8]
        if kind not in (b"iCCP", b"sRGB", b"gAMA", b"cHRM", b"cICP", b"cLLI"):
            out += data[at:end] + (added if kind == b"IHDR" else b"")
        at = end
    return bytes(out)


def to_png(wide: str, out: str, preset: dict, options: dict, light: Tuple[int, int], fields: Dict[str, str]) -> Tuple[int, int]:
    """A PQ PNG, of the bit depth and color limit set."""
    original = convert.png_size(wide)
    size = convert.target_size(original, preset["size"])
    filters = convert.scale_filters(size, original, options["resize"])
    filters, pixels = convert.png_pixels(filters, options, options["pngDepth"])
    arguments = [*(["-vf", filters[0]] if filters else []), "-pix_fmt", pixels, *convert.png_encoding(preset, options)]
    convert.save_picture(wide, out, *arguments)
    convert.rewrite(out, lambda data: _tagged(data, light, fields))
    return size


def _segments(data: bytes):
    """A JPEG's segments before its first scan, and the rest."""
    at, found = 2, []
    while data[at + 1] != 0xDA:
        end = at + 2 + struct.unpack_from(">H", data, at + 2)[0]
        found.append(data[at:end])
        at = end
    return found, data[at:]


def _small_profile(data: bytes) -> bytes:
    """Replaces the gain map's color profile with a small one and corrects the file's index of its pictures."""
    header = data.find(b"MPF\0") + 4
    if header < 4 or data[header : header + 2] != b"MM":
        raise Failure("convert", "bad_file", "unexpected gain map JPG: no picture index")
    directory = header + struct.unpack_from(">I", data, header + 4)[0]
    entries = None
    for index in range(struct.unpack_from(">H", data, directory)[0]):
        tag, _kind, _count, value = struct.unpack_from(">HHII", data, directory + 2 + 12 * index)
        if tag == 0xB002:
            entries = header + value
    if entries is None:
        raise Failure("convert", "bad_file", "unexpected gain map JPG: no picture entries")
    second = header + struct.unpack_from(">I", data, entries + 16 + 8)[0]
    if data[second : second + 2] != b"\xff\xd8":
        raise Failure("convert", "bad_file", "unexpected gain map JPG: no gain map")
    profile = icc.bt2020()
    segment = b"\xff\xe2" + struct.pack(">H", len(profile) + 16) + b"ICC_PROFILE\0\x01\x01" + profile
    segments, scan = _segments(data[second:])
    gain = b"\xff\xd8" + b"".join(segment if s[4:15] == b"ICC_PROFILE" else s for s in segments) + scan
    primary = bytearray(data[:second])
    struct.pack_into(">I", primary, entries + 4, len(primary))
    struct.pack_into(">II", primary, entries + 16 + 4, len(gain), len(primary) - header)
    return bytes(primary) + gain


def to_jpg(wide: str, sdr: str, out: str, preset: dict, options: dict, light: Tuple[int, int], comment: str, work: str) -> Tuple[int, int]:
    """A JPG whose picture is the tone mapped SDR one, with a gain map that restores the HDR one."""
    base = os.path.join(work, "base.jpg")
    size = convert.to_jpg(sdr, base, preset, options, comment)
    raw = os.path.join(work, "hdr.raw")
    filters = convert.scale_filters(size, convert.png_size(wide), options["resize"])
    convert.raw_10bit(wide, raw, filters)
    peak = max(SDR_WHITE_NITS, light[0])
    _run_tool(
        ["-m", "0", "-p", raw, "-i", base, "-w", str(size[0]), "-h", str(size[1])]
        + ["-a", "5", "-C", "2", "-c", "0", "-t", "2", "-R", "1"]
        + ["-L", str(peak + 1), "-k", "0.5", "-K", "%.2f" % max(1.01, peak / SDR_WHITE_NITS), "-z", out]
    )
    convert.rewrite(out, _small_profile)
    return size


def jpg_size(path: str) -> Tuple[int, int]:
    with open(path, "rb") as handle:
        segments, _scan = _segments(handle.read())
    frame = next(s for s in segments if s[1] in (0xC0, 0xC1, 0xC2))
    height, width = struct.unpack_from(">HH", frame, 5)
    return width, height


def decode_jpg(source: str, out: str) -> Tuple[int, int]:
    """The HDR picture of a gain map JPG as raw PQ pixels (x2bgr10le)."""
    _run_tool(["-m", "1", "-j", source, "-o", "2", "-O", "5", "-z", out])
    return jpg_size(source)
