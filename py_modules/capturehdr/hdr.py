"""HDR pictures made from a PQ capture: its brightness, 16 bit PQ PNG and gain map JPG.

The gain map JPG is made by libultrahdr's ultrahdr_app, taken from the plugin's bin/ and lib/ folders or from
the system. Without it an HDR screen's JPG is the tone mapped SDR picture alone.
"""
from __future__ import annotations

import array
import os
import shutil
import struct
import zlib
from typing import Dict, Tuple

from . import convert, icc

PLUGIN = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
SDR_WHITE_NITS = 203  # BT.2408: what a gain map counts its boost from


def tool() -> str:
    bundled = os.path.join(PLUGIN, "bin", "ultrahdr_app")
    return bundled if os.path.isfile(bundled) else shutil.which("ultrahdr_app") or ""


def _run_tool(arguments: list) -> None:
    env = convert.environment()
    env["LD_LIBRARY_PATH"] = os.pathsep.join(filter(None, [os.path.join(PLUGIN, "lib"), env.get("LD_LIBRARY_PATH")]))
    convert.run([tool(), *arguments], env=env)


def decode(source: str, table: str, wide: str, work: str) -> Tuple[int, int]:
    """Decodes a PQ capture once, through the color table if one is in use, to the 16 bit PNG every output is
    made from. Returns its highest and average luminance in nits, which are written into the PNG."""
    chain = "format=rgb48be"
    if table:
        cube = os.path.join(work, "look.cube")  # a path that needs no escaping inside ffmpeg's filter
        shutil.copyfile(table, cube)
        # The result is kept at the capture's 10 bits.
        rounded = "round(val*1023/65535)*65535/1023"
        chain += ",lut3d=file='%s':interp=tetrahedral,format=gbrp16le" % cube
        chain += ",lutrgb=r='%s':g='%s':b='%s',format=rgb48be" % (rounded, rounded, rounded)
    convert.ffmpeg(source, "-vf", chain, "-frames:v", "1", "-compression_level", "0", "-update", "1", wide)
    light = measure(wide)
    with open(wide, "rb") as handle:
        data = handle.read()
    with open(wide, "wb") as handle:
        handle.write(_tagged(data, light, {}))
    return light


def _linear() -> str:
    """ffmpeg's expression for a 16 bit PQ value as linear light, 65535 being 10000 nits."""
    encoded = "pow(val/65535,1/78.84375)"
    return "65535*pow(max(%s-0.8359375,0)/(18.8515625-18.6875*%s),1/0.1593017578125)" % (encoded, encoded)


def measure(source: str) -> Tuple[int, int]:
    """The highest and the average luminance of a PQ BT.2020 picture, in nits."""
    curve = _linear()
    chain = "format=gbrp16le,lutrgb=r='%s':g='%s':b='%s'," % (curve, curve, curve)
    chain += "colorchannelmixer=rr=0.2627:rg=0.6780:rb=0.0593,extractplanes=r"
    raw = convert.ffmpeg(source, "-vf", chain, "-frames:v", "1", "-f", "rawvideo", "-pix_fmt", "gray16le", "-")
    values = array.array("H", raw)
    nits = 10000 / 65535
    return max(1, round(max(values) * nits)), max(1, round(sum(values) / len(values) * nits))


def _chunk(name: bytes, body: bytes) -> bytes:
    return struct.pack(">I", len(body)) + name + body + struct.pack(">I", zlib.crc32(name + body))


def _tagged(data: bytes, light: Tuple[int, int], fields: Dict[str, str]) -> bytes:
    """The PNG marked as PQ BT.2020, with its light level and the text fields."""
    added = _chunk(b"cICP", bytes([9, 16, 0, 1])) + _chunk(b"cLLI", struct.pack(">II", light[0] * 10000, light[1] * 10000))
    added += b"".join(_chunk(b"iTXt", key.encode() + b"\0\0\0\0\0" + value.encode()) for key, value in fields.items())
    out, at = bytearray(data[:8]), 8  # a picture has thousands of chunks
    while at < len(data):
        end = at + 12 + struct.unpack_from(">I", data, at)[0]
        kind = data[at + 4 : at + 8]
        if kind not in (b"iCCP", b"sRGB", b"gAMA", b"cHRM", b"cICP", b"cLLI"):
            out += data[at:end] + (added if kind == b"IHDR" else b"")
        at = end
    return bytes(out)


def to_png(wide: str, out: str, preset: dict, options: dict, light: Tuple[int, int], fields: Dict[str, str]) -> Tuple[int, int]:
    """A 16 bit PQ PNG. The bit depth and color limit options are for SDR pictures only."""
    original = convert.png_size(wide)
    size = convert.scaled(*original, preset["size"]) if preset["size"] < 100 else original
    filters = convert._scale(size, original, options["resize"])
    arguments = ["-vf", filters[0]] if filters else []
    arguments += ["-pix_fmt", "rgb48be", "-pred", "mixed" if options["pngFilter"] == "adaptive" else options["pngFilter"]]
    arguments += ["-compression_level", str(preset["compression"])]
    arguments += ["-flags", "+ildct"] if options["pngInterlace"] else []
    convert.ffmpeg(wide, *arguments, "-frames:v", "1", "-update", "1", out)
    with open(out, "rb") as handle:
        data = handle.read()
    with open(out, "wb") as handle:
        handle.write(_tagged(data, light, fields))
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
        raise RuntimeError("unexpected gain map JPG: no picture index")
    directory = header + struct.unpack_from(">I", data, header + 4)[0]
    entries = None
    for index in range(struct.unpack_from(">H", data, directory)[0]):
        tag, _kind, _count, value = struct.unpack_from(">HHII", data, directory + 2 + 12 * index)
        if tag == 0xB002:
            entries = header + value
    if entries is None:
        raise RuntimeError("unexpected gain map JPG: no picture entries")
    second = header + struct.unpack_from(">I", data, entries + 16 + 8)[0]
    if data[second : second + 2] != b"\xff\xd8":
        raise RuntimeError("unexpected gain map JPG: no gain map")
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
    filters = convert._scale(size, convert.png_size(wide), options["resize"])
    convert.ffmpeg(wide, *(["-vf", filters[0]] if filters else []), "-frames:v", "1", "-f", "rawvideo", "-pix_fmt", "x2bgr10le", raw)
    peak = max(SDR_WHITE_NITS, light[0])
    _run_tool(
        ["-m", "0", "-p", raw, "-i", base, "-w", str(size[0]), "-h", str(size[1])]
        + ["-a", "5", "-C", "2", "-c", "0", "-t", "2", "-R", "1"]
        + ["-L", str(peak + 1), "-k", "0.5", "-K", "%.2f" % max(1.01, peak / SDR_WHITE_NITS), "-z", out]
    )
    with open(out, "rb") as handle:
        data = handle.read()
    with open(out, "wb") as handle:
        handle.write(_small_profile(data))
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
