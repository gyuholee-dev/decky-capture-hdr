"""Turns gamescope's captures into the files the settings ask for, with the system's ffmpeg, cjpeg and avif tools."""
from __future__ import annotations

import logging
import os
import struct
import subprocess
import zlib
from typing import Callable, Dict, List, Optional, Sequence, Tuple
from xml.sax.saxutils import escape

from .errors import Failure

TIMEOUT = 120
PQ = 16  # the transfer characteristic of HDR pictures
# The brightness in nits that becomes white when tone mapping is not possible, measured against gamescope's own
# SDR screenshots.
SDR_WHITE = 510


def environment() -> Dict[str, str]:
    env = dict(os.environ)
    if "LD_LIBRARY_PATH_ORIG" in env:  # Decky's own libraries must not leak into a system tool
        env["LD_LIBRARY_PATH"] = env["LD_LIBRARY_PATH_ORIG"]
    else:
        env.pop("LD_LIBRARY_PATH", None)
    return env


def run(command: List[str], stdin: Optional[bytes] = None, env: Optional[Dict[str, str]] = None) -> bytes:
    try:
        done = subprocess.run(command, input=stdin, capture_output=True, env=env or environment(), timeout=TIMEOUT)
    except FileNotFoundError as error:
        raise Failure("convert", "no_tool", str(error))
    except subprocess.TimeoutExpired as error:
        raise Failure("convert", "timeout", str(error))
    if done.returncode != 0:
        raise Failure("convert", "failed", "%s failed: %s" % (command[0], done.stderr.decode(errors="replace").strip()[-300:]))
    return done.stdout


def ffmpeg(source: str, *arguments: str, input_format: Sequence[str] = ()) -> bytes:
    return run(["ffmpeg", "-hide_banner", "-loglevel", "error", "-y", *input_format, "-i", source, *arguments])


def save_picture(source: str, out: str, *arguments: str, input_format: Sequence[str] = ()) -> None:
    """ffmpeg making one picture file."""
    ffmpeg(source, *arguments, "-frames:v", "1", "-update", "1", out, input_format=input_format)


def raw_10bit(source: str, out: str, filters: Sequence[str] = ()) -> None:
    """A picture as raw 10 bit pixels (x2bgr10le), with its values kept. Asked for x2bgr10le straight from 16 bits,
    ffmpeg raises them by a step or two, which on a PQ picture is some 2% of light; by way of planar 10 bit it does
    not."""
    chain = [*filters, "format=gbrp10le"]
    with open(source, "rb") as handle:
        head = handle.read(25)
    if head[1:4] == b"PNG" and head[24] <= 8:  # ffmpeg widens 8 bits by shifting them, which falls short of full scale
        fill = "val*257/256"
        chain = ["format=rgb48le", "lutrgb=r=%s:g=%s:b=%s" % (fill, fill, fill), *chain]
    ffmpeg(source, "-vf", ",".join(chain), "-frames:v", "1", "-f", "rawvideo", "-pix_fmt", "x2bgr10le", out)


def decode_avif(source: str, out: str, depth: int) -> None:
    """An AVIF file as a PNG. A 16 bit one is only read again, so it is not compressed."""
    run(["avifdec", "-d", str(depth), *(["--png-compress", "0"] if depth == 16 else []), source, out])


def rewrite(path: str, change: Callable[[bytes], bytes]) -> None:
    with open(path, "rb") as handle:
        data = handle.read()
    with open(path, "wb") as handle:
        handle.write(change(data))


def png_size(path: str) -> Tuple[int, int]:
    with open(path, "rb") as handle:
        return struct.unpack(">II", handle.read(24)[16:24])


def png_chunk(name: bytes, body: bytes) -> bytes:
    return struct.pack(">I", len(body)) + name + body + struct.pack(">I", zlib.crc32(name + body))


def png_text(fields: Dict[str, str]) -> bytes:
    """The chunks that hold text fields."""
    return b"".join(png_chunk(b"iTXt", key.encode() + b"\0\0\0\0\0" + value.encode()) for key, value in fields.items())


def target_size(original: Tuple[int, int], percent: int) -> Tuple[int, int]:
    """The size a picture is saved in: as it is, or scaled down to even sides."""
    if percent >= 100:
        return original
    return max(2, round(original[0] * percent / 200) * 2), max(2, round(original[1] * percent / 200) * 2)


def scale_filters(size: Tuple[int, int], original: Tuple[int, int], method: str) -> List[str]:
    """ffmpeg's filter from one size to the other, if they differ."""
    return [] if size == original else ["scale=%d:%d:flags=%s" % (size[0], size[1], method)]


def png_encoding(preset: dict, options: dict) -> List[str]:
    """ffmpeg's arguments for how a PNG is compressed."""
    arguments = ["-pred", "mixed"]  # the filter is chosen line by line
    arguments += ["-compression_level", str(preset["compression"])]
    return arguments + (["-flags", "+ildct"] if options["pngInterlace"] else [])


def png_pixels(filters: List[str], options: dict, depth: int) -> Tuple[List[str], str]:
    """The filters and the pixel format for a PNG of this bit depth, within the color limit if one is set."""
    if not options["pngColors"]:
        return filters, "rgb48be" if depth == 16 else "rgb24"
    chain = ",".join(filters + ["split[a][b]"])
    return [chain + ";[a]palettegen=max_colors=%d:reserve_transparent=0[p];[b][p]paletteuse" % options["pngColors"]], "pal8"


def _tone_map(wide: str, out: str, tone_mapper: str, before: str = "", arguments: Sequence[str] = ()) -> None:
    """An SDR picture of a PQ PNG, `before` the mapping changed by these filters."""
    mapping = "libplacebo=tonemapping=%s:peak_detect=0:colorspace=gbr:color_primaries=bt709" % tone_mapper
    mapping += ":color_trc=iec61966-2-1:range=pc:format=rgb24"
    try:
        save_picture(wide, out, "-vf", before + mapping, *arguments)
        return
    except RuntimeError:
        logging.getLogger(__name__).warning("libplacebo failed, clipping at %d nits", SDR_WHITE, exc_info=True)
    chain = (
        "zscale=tin=smpte2084:pin=bt2020:min=gbr:rin=full:t=linear:npl=%d,format=gbrpf32le,"
        "zscale=p=bt709,tonemap=clip:desat=0,zscale=t=iec61966-2-1:m=gbr:r=pc,format=rgb24" % SDR_WHITE
    )
    save_picture(wide, out, "-vf", before + chain, *arguments)


def to_sdr(source: str, wide: str, out: str, tone_mapper: str) -> None:
    """An 8 bit sRGB PNG of a capture. An HDR one is read from `wide`, its PQ PNG with its light level (hdr.decode)."""
    if not wide:
        decode_avif(source, out, 8)
        return
    _tone_map(wide, out, tone_mapper)


def to_jpg(source: str, out: str, preset: dict, options: dict, comment: str) -> Tuple[int, int]:
    original = png_size(source)
    size = target_size(original, preset["size"])
    filters = scale_filters(size, original, options["resize"])
    ppm = ffmpeg(source, *(["-vf", ",".join(filters)] if filters else []), "-pix_fmt", "rgb24", "-f", "image2pipe", "-c:v", "ppm", "-")
    sample = {"444": "1x1", "422": "2x1", "420": "2x2"}[options["jpgSubsampling"]]
    command = ["cjpeg", "-quality", str(preset["quality"]), "-sample", sample]
    command += ["-progressive"] if options["jpgProgressive"] else []
    command += ["-optimize"] if options["jpgOptimize"] else []
    data = run(command, ppm)
    if comment:  # a comment segment right after the start of the image
        text = comment.encode()[:65000]
        data = data[:2] + b"\xff\xfe" + struct.pack(">H", len(text) + 2) + text + data[2:]
    with open(out, "wb") as handle:
        handle.write(data)
    return size


def to_png(source: str, out: str, preset: dict, options: dict, fields: Dict[str, str]) -> Tuple[int, int]:
    original = png_size(source)
    size = target_size(original, preset["size"])
    filters = scale_filters(size, original, options["resize"])
    filters, pixels = png_pixels(filters, options, 8)  # an SDR picture has 8 bits to save
    arguments = ["-pix_fmt", pixels, *(["-vf", ",".join(filters)] if filters else []), *png_encoding(preset, options)]
    save_picture(source, out, *arguments)
    if fields:
        after_header = 8 + 25  # signature and IHDR
        rewrite(out, lambda data: data[:after_header] + png_text(fields) + data[after_header:])
    return size


def avif_colors(path: str) -> Tuple[int, int, Optional[Tuple[int, int]]]:
    """Primaries, transfer characteristic and content light level written in an AVIF file."""
    with open(path, "rb") as handle:
        head = handle.read(8192)
    at = head.find(b"colrnclx")
    primaries, transfer = struct.unpack_from(">HH", head, at + 8) if at >= 0 else (1, 13)
    at = head.find(b"clli")
    light = struct.unpack_from(">HH", head, at + 4) if at >= 0 else None
    return primaries, transfer, light


def to_avif(
    decoded: str, out: str, preset: dict, options: dict, comment: str, work: str,
    primaries: int, transfer: int, light: Optional[Tuple[int, int]],
) -> Tuple[int, int, bool]:
    """From a 16 bit PNG of the capture. Returns width, height and whether the picture is HDR."""
    hdr = transfer == PQ
    original = png_size(decoded)
    size = target_size(original, preset["size"])
    if size != original:
        resized = os.path.join(work, "resized.png")
        save_picture(decoded, resized, "-vf", scale_filters(size, original, options["resize"])[0], "-pix_fmt", "rgb48be")
        decoded = resized
    command = ["avifenc", "-s", str(options["avifSpeed"]), "-d", str(options["avifDepth"])]
    if options["avifLossless"]:
        command += ["--lossless", "-y", "444", "--cicp", "%d/%d/0" % (primaries, transfer)]
    else:
        matrix = 9 if primaries == 9 else 1
        command += ["-q", str(preset["avifQuality"]), "-y", options["avifSubsampling"], "--cicp", "%d/%d/%d" % (primaries, transfer, matrix)]
    if hdr and light:
        command += ["--clli", "%d,%d" % light]
    if comment:
        xmp = os.path.join(work, "comment.xmp")
        with open(xmp, "w", encoding="utf-8") as handle:
            handle.write(
                '<x:xmpmeta xmlns:x="adobe:ns:meta/"><rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#">'
                '<rdf:Description xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:description>%s</dc:description>'
                "</rdf:Description></rdf:RDF></x:xmpmeta>" % escape(comment)
            )
        command += ["--ignore-xmp", "--xmp", xmp]
    run(command + [decoded, out])
    return size[0], size[1], hdr


def thumbnail(source: str, wide: str, out: str, tone_mapper: str) -> None:
    """A small SDR JPG of a capture, `wide` as for to_sdr. An HDR one is shrunk first, so that far fewer pixels are
    tone mapped."""
    shrink, encoding = "scale=480:-2:flags=lanczos", ["-q:v", "5"]
    if wide:
        _tone_map(wide, out, tone_mapper, shrink + ",", encoding)
        return
    full = out + ".png"
    decode_avif(source, full, 8)
    save_picture(full, out, "-vf", shrink, *encoding)
