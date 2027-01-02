"""Shows HDR pictures over the whole screen in Game Mode.

Steam's own pages are SDR, so an HDR screenshot needs a window of its own: an X11 window with an HDR10 Vulkan
swapchain (through gamescope's WSI layer). It lies under Steam's page (layer.py), so that Steam's menus, its volume
bar and the plugin's own page are over the picture. The window takes no input.

Run as a program with the system's python3. It first answers "ready WIDTH HEIGHT" with the screen's size, then reads
one command a line:
  show SDR MODE WIDTH HEIGHT PATH[<tab>THUMBNAIL]   the raw picture at PATH (ffmpeg's x2bgr10le), fitted to the screen;
      the rest of the screen shows THUMBNAIL blurred. SDR is 1 for an SDR picture, 0 for an HDR one (PQ BT.2020 values).
      MODE is what an HDR picture is shown as: 0 itself, 1 with its waveform and gamut diagram, 2 to 4 as a heatmap,
      extended heatmap or classic heatmap. Answers "shown", for an
      HDR picture followed by its measures: brightest, average and darkest nits, percent in BT.709, DCI-P3 and BT.2020.
  blank                        gives up the place under Steam and waits out of sight. Answers "shown".
It is fully transparent until the first picture too, and ends when standard input closes. view.spv does the drawing.
With the argument "restore" it only clears what a window that ended badly left on the screen.
"""
from __future__ import annotations

import ctypes
import json
import os
import select
import subprocess
import sys
from ctypes import POINTER, byref, c_char_p, c_float, c_int, c_long, c_uint32, c_uint64, c_ulong, c_void_p

import errors  # beside this file, which is run as a program
import layer
from errors import Failure

u32, u64, ptr = c_uint32, c_uint64, c_void_p

FORMAT_A2B10G10R10 = 64
COLOR_SPACE_HDR10_ST2084 = 1000104008
LAYOUT_UNDEFINED, LAYOUT_TRANSFER_DST, LAYOUT_PRESENT = 0, 7, 1000001002
STORAGE_BUFFER, COMPUTE = 7, 0x20
SHADER = os.path.join(os.path.dirname(__file__), "view.spv")
# The graphs of the analysis, from StreamHDR's textures: the diagram at 0.4687 of its size on a screen 1920 wide, the
# waveform as high as the diagram.
TEXTURES = os.path.join(os.path.dirname(__file__), "analysis")
GRAPH_SCALE = 0.4687 / 1920  # of the screen's width, per texture pixel
SCALE_SIZE = (2130, 1150)  # the waveform's scale
PLOT = (250, 64, 1820, 1024)  # where the marks are on it: left, top, width, height
DIAGRAM_SIZE = (836, 937)  # the gamut diagram
ABOVE_HINTS = 0.9355  # where Steam's button hints begin, as a part of the screen's height
GAP = 16 / 1022  # of the screen's width: the graphs stand off the side edges and the hints as the page's info box does
MEASURES = 5  # words of the measures before the columns' sums
BACKDROP = (240, 150)  # the size the thumbnail is blurred at: an eighth of a screen 1920 wide
BLUR = 8  # its sigma there, 64 pixels of that screen

def struct(name, *fields):
    return type(name, (ctypes.Structure,), {"_fields_": list(fields)})


def info(name, kind, *fields):
    """A Vulkan structure that starts with sType and pNext."""
    cls = struct(name, ("sType", u32), ("pNext", ptr), *fields)
    return lambda **values: cls(sType=kind, **values)


ApplicationInfo = info("ApplicationInfo", 0, ("name", c_char_p), ("version", u32), ("engine", c_char_p), ("engineVersion", u32), ("apiVersion", u32))
InstanceInfo = info("InstanceInfo", 1, ("flags", u32), ("app", ptr), ("layerCount", u32), ("layers", ptr), ("extensionCount", u32), ("extensions", POINTER(c_char_p)))
QueueInfo = info("QueueInfo", 2, ("flags", u32), ("family", u32), ("count", u32), ("priorities", POINTER(c_float)))
DeviceInfo = info("DeviceInfo", 3, ("flags", u32), ("queueCount", u32), ("queues", ptr), ("layerCount", u32), ("layers", ptr), ("extensionCount", u32), ("extensions", POINTER(c_char_p)), ("features", ptr))
SurfaceInfo = info("SurfaceInfo", 1000004000, ("flags", u32), ("display", ptr), ("window", c_ulong))
Extent2D = struct("Extent2D", ("width", u32), ("height", u32))
SwapchainInfo = info(
    "SwapchainInfo", 1000001000, ("flags", u32), ("surface", u64), ("minImageCount", u32), ("format", u32), ("colorSpace", u32),
    ("extent", Extent2D), ("layers", u32), ("usage", u32), ("sharing", u32), ("familyCount", u32), ("families", ptr),
    ("preTransform", u32), ("compositeAlpha", u32), ("presentMode", u32), ("clipped", u32), ("old", u64),
)
BufferInfo = info("BufferInfo", 12, ("flags", u32), ("size", u64), ("usage", u32), ("sharing", u32), ("familyCount", u32), ("families", ptr))
Requirements = struct("Requirements", ("size", u64), ("alignment", u64), ("types", u32))
AllocateInfo = info("AllocateInfo", 5, ("size", u64), ("type", u32))
MemoryType = struct("MemoryType", ("flags", u32), ("heap", u32))
MemoryHeap = struct("MemoryHeap", ("size", u64), ("flags", u32))
MemoryProperties = struct("MemoryProperties", ("typeCount", u32), ("types", MemoryType * 32), ("heapCount", u32), ("heaps", MemoryHeap * 16))
PoolInfo = info("PoolInfo", 39, ("flags", u32), ("family", u32))
CommandInfo = info("CommandInfo", 40, ("pool", u64), ("level", u32), ("count", u32))
BeginInfo = info("BeginInfo", 42, ("flags", u32), ("inheritance", ptr))
Range = struct("Range", ("aspect", u32), ("baseMip", u32), ("mips", u32), ("baseLayer", u32), ("layers", u32))
ImageBarrier = info("ImageBarrier", 45, ("srcAccess", u32), ("dstAccess", u32), ("oldLayout", u32), ("newLayout", u32), ("srcFamily", u32), ("dstFamily", u32), ("image", u64), ("range", Range))
BufferImageCopy = struct(
    "BufferImageCopy", ("offset", u64), ("rowLength", u32), ("imageHeight", u32), ("aspect", u32), ("mip", u32), ("baseLayer", u32),
    ("layers", u32), ("x", c_int), ("y", c_int), ("z", c_int), ("width", u32), ("height", u32), ("depth", u32),
)
FenceInfo = info("FenceInfo", 8, ("flags", u32))
SubmitInfo = info("SubmitInfo", 4, ("waitCount", u32), ("waits", ptr), ("stages", ptr), ("commandCount", u32), ("commands", ptr), ("signalCount", u32), ("signals", ptr))
PresentInfo = info("PresentInfo", 1000001001, ("waitCount", u32), ("waits", ptr), ("swapchainCount", u32), ("swapchains", POINTER(u64)), ("indices", POINTER(u32)), ("results", ptr))


ShaderInfo = info("ShaderInfo", 16, ("flags", u32), ("size", ctypes.c_size_t), ("code", ptr))
Binding = struct("Binding", ("binding", u32), ("type", u32), ("count", u32), ("stages", u32), ("samplers", ptr))
SetLayoutInfo = info("SetLayoutInfo", 32, ("flags", u32), ("count", u32), ("bindings", ptr))
PushRange = struct("PushRange", ("stages", u32), ("offset", u32), ("size", u32))
LayoutInfo = info("LayoutInfo", 30, ("flags", u32), ("setCount", u32), ("sets", ptr), ("pushCount", u32), ("pushes", ptr))
StageInfo = info("StageInfo", 18, ("flags", u32), ("stage", u32), ("module", u64), ("name", c_char_p), ("specialization", ptr))
Stage = type(StageInfo())
PipelineInfo = info("PipelineInfo", 29, ("flags", u32), ("stage", Stage), ("layout", u64), ("base", u64), ("baseIndex", c_int))
PoolSize = struct("PoolSize", ("type", u32), ("count", u32))
DescriptorPoolInfo = info("DescriptorPoolInfo", 33, ("flags", u32), ("maxSets", u32), ("sizeCount", u32), ("sizes", ptr))
SetInfo = info("SetInfo", 34, ("pool", u64), ("count", u32), ("layouts", ptr))
BufferRange = struct("BufferRange", ("buffer", u64), ("offset", u64), ("range", u64))
Write = info("Write", 35, ("set", u64), ("binding", u32), ("element", u32), ("count", u32), ("type", u32), ("image", ptr), ("buffer", ptr), ("texel", ptr))
MemoryBarrier = info("MemoryBarrier", 46, ("srcAccess", u32), ("dstAccess", u32))
Push = struct(
    "Push", ("screenWidth", c_int), ("screenHeight", c_int), ("width", c_int), ("height", c_int), ("x", c_float), ("y", c_float),
    ("cos", c_float), ("sin", c_float), ("scale", c_float), ("nits", c_float), ("mode", c_int), ("stage", c_int),
    ("wave", c_int * 4), ("plot", c_int * 4), ("cie", c_int * 4), ("white", c_float), ("shrink", c_float), ("behind", c_int),
)


CARDINAL = 6  # an X atom that is always the same


def open_display():
    """libX11 and a connection to the display."""
    x = ctypes.CDLL("libX11.so.6")
    x.XOpenDisplay.restype = ptr
    x.XDisplayWidth.argtypes = x.XDisplayHeight.argtypes = [ptr, c_int]
    display = x.XOpenDisplay(None)
    if not display:
        raise Failure("display", "no_display", "cannot open the X display")
    return x, display


class Window:
    """The X11 window: as large as the screen, without input, out of sight at first."""

    def __init__(self):
        self.x, self.display = x, display = open_display()
        x.XDefaultRootWindow.argtypes = [ptr]
        x.XDefaultRootWindow.restype = c_ulong
        x.XCreateSimpleWindow.restype = c_ulong
        x.XCreateSimpleWindow.argtypes = [ptr, c_ulong, c_int, c_int, u32, u32, u32, c_ulong, c_ulong]
        x.XInternAtom.restype = c_ulong
        x.XInternAtom.argtypes = [ptr, c_char_p, c_int]
        x.XChangeProperty.argtypes = [ptr, c_ulong, c_ulong, c_ulong, c_int, c_int, ptr, c_int]
        x.XStoreName.argtypes = [ptr, c_ulong, c_char_p]
        x.XMapWindow.argtypes = [ptr, c_ulong]
        x.XSync.argtypes = [ptr, c_int]
        self.width, self.height = x.XDisplayWidth(display, 0), x.XDisplayHeight(display, 0)
        self.id = x.XCreateSimpleWindow(display, x.XDefaultRootWindow(display), 0, 0, self.width, self.height, 0, 0, 0)
        x.XStoreName(display, self.id, b"CaptureHDR HDR")
        self._property(b"GAMESCOPE_EXTERNAL_OVERLAY", [1])  # until it is put under Steam's page
        # WM_HINTS with InputHint set and input false: the window never takes the keyboard focus.
        self._property(b"WM_HINTS", [1, 0, 0, 0, 0, 0, 0, 0, 0], kind=b"WM_HINTS")
        self.visible(False)
        x.XMapWindow(display, self.id)
        x.XSync(display, 0)

    def _property(self, name: bytes, values: list, kind: bytes = b"") -> None:
        atom = self.x.XInternAtom(self.display, name, 0)
        type_atom = self.x.XInternAtom(self.display, kind, 0) if kind else CARDINAL
        data = (c_long * len(values))(*values)
        self.x.XChangeProperty(self.display, self.id, atom, type_atom, 32, 0, byref(data), len(values))

    def visible(self, value: bool) -> None:
        """A window gamescope sees as fully transparent is not painted."""
        self._property(b"_NET_WM_WINDOW_OPACITY", [0xFFFFFFFF if value else 0])
        self.x.XSync(self.display, 0)


class Screen:
    def __init__(self):
        self.vk = vk = ctypes.CDLL("libvulkan.so.1")
        self.window = Window()
        self.width, self.height = width, height = self.window.width, self.window.height

        extensions = (c_char_p * 3)(b"VK_KHR_surface", b"VK_KHR_xlib_surface", b"VK_EXT_swapchain_colorspace")
        application = ApplicationInfo(name=b"CaptureHDR", apiVersion=1 << 22 | 1 << 12)
        instance = self.create("vkCreateInstance", InstanceInfo(app=ctypes.cast(byref(application), ptr), extensionCount=3, extensions=extensions), ptr)
        count, devices = u32(8), (ptr * 8)()
        self.call("vkEnumeratePhysicalDevices", instance, byref(count), devices)
        physical = ptr(devices[0])
        surface = self.create("vkCreateXlibSurfaceKHR", SurfaceInfo(display=self.window.display, window=self.window.id), u64, instance)

        supported = u32()
        self.call("vkGetPhysicalDeviceSurfaceSupportKHR", physical, u32(0), surface, byref(supported))
        formats = u32(128)
        pairs = (u32 * 256)()
        self.call("vkGetPhysicalDeviceSurfaceFormatsKHR", physical, surface, byref(formats), pairs)
        offered = {(pairs[i * 2], pairs[i * 2 + 1]) for i in range(formats.value)}
        if not supported.value or (FORMAT_A2B10G10R10, COLOR_SPACE_HDR10_ST2084) not in offered:
            raise Failure("display", "no_hdr", "the screen offers no HDR10 output")

        priority = c_float(1.0)
        queues = QueueInfo(family=0, count=1, priorities=ctypes.pointer(priority))
        names = (c_char_p * 1)(b"VK_KHR_swapchain")
        self.device = self.create("vkCreateDevice", DeviceInfo(queueCount=1, queues=ctypes.cast(byref(queues), ptr), extensionCount=1, extensions=names), ptr, physical)
        self.queue = ptr()
        vk.vkGetDeviceQueue(self.device, u32(0), u32(0), byref(self.queue))

        self.swapchain = self.create(
            "vkCreateSwapchainKHR",
            SwapchainInfo(
                surface=surface.value, minImageCount=3, format=FORMAT_A2B10G10R10, colorSpace=COLOR_SPACE_HDR10_ST2084,
                extent=Extent2D(width, height), layers=1, usage=0x2 | 0x10, preTransform=1, compositeAlpha=2, presentMode=2, clipped=1,
            ),
            u64,
            self.device,
        )
        count = u32(16)
        self.images = (u64 * 16)()
        self.call("vkGetSwapchainImagesKHR", self.device, self.swapchain, byref(count), self.images)

        self.properties = MemoryProperties()
        vk.vkGetPhysicalDeviceMemoryProperties(physical, byref(self.properties))
        self.size = width * height * 4
        # What is drawn, then copied to the swapchain's image: used by the GPU only.
        self.target, _ = self.make_buffer(self.size, 0x20 | 0x1, 0x1)
        self.source, self.source_memory, self.source_size, self.pixels = None, None, 0, ptr()
        self.make_graphs()
        self.make_backdrop()
        self.mode = 0
        self.make_pipeline()

        self.path = ""
        self.width_of_picture = self.height_of_picture = 0
        self.sdr, self.nits = False, 0.0  # an SDR picture's white; 0 for an HDR one
        self.layer = layer.Layer()
        self.layer.release()  # what a window before this one may have left

        self.pool = self.create("vkCreateCommandPool", PoolInfo(flags=0x2, family=0), u64, self.device)
        self.command = ptr()
        wanted = CommandInfo(pool=self.pool.value, level=0, count=1)
        self.call("vkAllocateCommandBuffers", self.device, byref(wanted), byref(self.command))
        self.fence = self.create("vkCreateFence", FenceInfo(), u64, self.device)

    def call(self, name: str, *arguments) -> None:
        result = getattr(self.vk, name)(*arguments)
        if result not in (0, 1000001003):  # success, or a swapchain that is merely not ideal
            raise Failure("display", "graphics", "%s returned %d" % (name, result))

    def create(self, name: str, description, handle_type, *owner):
        handle = handle_type()
        self.call(name, *owner, byref(description), None, byref(handle))
        return handle

    def wait(self) -> None:
        self.call("vkWaitForFences", self.device, u32(1), byref(self.fence), u32(1), u64(5_000_000_000))
        self.call("vkResetFences", self.device, u32(1), byref(self.fence))

    def barrier(self, image: int, old: int, new: int, source: int, destination: int) -> None:
        change = ImageBarrier(
            srcAccess=0, dstAccess=0x1000 if new == LAYOUT_TRANSFER_DST else 0, oldLayout=old, newLayout=new,
            srcFamily=0xFFFFFFFF, dstFamily=0xFFFFFFFF, image=image, range=Range(1, 0, 1, 0, 1),
        )
        self.vk.vkCmdPipelineBarrier(self.command, u32(source), u32(destination), u32(0), u32(0), None, u32(0), None, u32(1), byref(change))

    def make_buffer(self, size: int, usage: int, properties: int) -> tuple:
        buffer = self.create("vkCreateBuffer", BufferInfo(size=size, usage=usage), u64, self.device)
        needed = Requirements()
        self.vk.vkGetBufferMemoryRequirements(self.device, buffer, byref(needed))
        types = self.properties
        kind = next(i for i in range(types.typeCount) if needed.types >> i & 1 and types.types[i].flags & properties == properties)
        memory = self.create("vkAllocateMemory", AllocateInfo(size=needed.size, type=kind), u64, self.device)
        self.call("vkBindBufferMemory", self.device, buffer, memory, u64(0))
        return buffer, memory

    def make_pipeline(self) -> None:
        with open(SHADER, "rb") as handle:
            code = handle.read()
        words = ctypes.create_string_buffer(code, len(code))
        module = self.create("vkCreateShaderModule", ShaderInfo(size=len(code), code=ctypes.cast(words, ptr)), u64, self.device)
        bindings = (Binding * 6)(*(Binding(number, STORAGE_BUFFER, 1, COMPUTE, None) for number in range(6)))
        sets = self.create("vkCreateDescriptorSetLayout", SetLayoutInfo(count=6, bindings=ctypes.cast(bindings, ptr)), u64, self.device)
        layouts = (u64 * 1)(sets.value)
        pushed = PushRange(COMPUTE, 0, ctypes.sizeof(Push))
        self.layout = self.create(
            "vkCreatePipelineLayout",
            LayoutInfo(setCount=1, sets=ctypes.cast(layouts, ptr), pushCount=1, pushes=ctypes.cast(byref(pushed), ptr)),
            u64, self.device,
        )
        wanted = PipelineInfo(stage=StageInfo(stage=COMPUTE, module=module.value, name=b"main"), layout=self.layout.value, baseIndex=-1)
        self.pipeline = u64()
        self.call("vkCreateComputePipelines", self.device, u64(0), u32(1), byref(wanted), None, byref(self.pipeline))
        sizes = PoolSize(STORAGE_BUFFER, 6)
        pool = self.create("vkCreateDescriptorPool", DescriptorPoolInfo(maxSets=1, sizeCount=1, sizes=ctypes.cast(byref(sizes), ptr)), u64, self.device)
        self.set = u64()
        self.call("vkAllocateDescriptorSets", self.device, byref(SetInfo(pool=pool.value, count=1, layouts=ctypes.cast(layouts, ptr))), byref(self.set))

    def point(self, binding: int, buffer: int, size: int) -> None:
        area = BufferRange(buffer, 0, size)
        write = Write(set=self.set.value, binding=binding, count=1, type=STORAGE_BUFFER, buffer=ctypes.cast(byref(area), ptr))
        self.vk.vkUpdateDescriptorSets(self.device, u32(1), byref(write), u32(0), None)

    def load(self, path: str, width: int, height: int) -> None:
        """Puts the picture where the shader reads it."""
        size = width * height * 4
        with open(path, "rb") as handle:
            data = handle.read()
        if len(data) != size:
            raise Failure("display", "bad_picture", "the picture has the wrong size")
        if size > self.source_size:  # a larger one than any before
            if self.source:
                self.vk.vkDestroyBuffer(self.device, self.source, None)
                self.vk.vkFreeMemory(self.device, self.source_memory, None)
            self.source, self.source_memory = self.make_buffer(size, 0x20, 0x6)
            self.call("vkMapMemory", self.device, self.source_memory, u64(0), u64(size), u32(0), byref(self.pixels))
            self.source_size = size
        ctypes.memmove(self.pixels, data, size)
        self.point(0, self.source.value, size)
        self.point(1, self.target.value, self.size)
        self.point(2, self.marks.value, self.marks_size)
        self.point(3, self.tally.value, self.tally_size)
        self.point(4, self.atlas.value, self.atlas_size)
        self.point(5, self.backdrop.value, self.backdrop_size)
        self.path, self.width_of_picture, self.height_of_picture = path, width, height

    def make_backdrop(self) -> None:
        self.backdrop_size = BACKDROP[0] * BACKDROP[1] * 4
        self.backdrop, memory = self.make_buffer(self.backdrop_size, 0x20, 0x6)
        self.backdrop_pixels, self.behind_path, self.behind = ptr(), "", False
        self.call("vkMapMemory", self.device, memory, u64(0), u64(self.backdrop_size), u32(0), byref(self.backdrop_pixels))

    def load_backdrop(self, path: str) -> None:
        """Blurs the thumbnail for what stands about the picture. Without one that area stays black."""
        if path == self.behind_path:
            return
        self.behind_path, self.behind = path, False
        if not path:
            return
        filters = "scale=%d:%d:force_original_aspect_ratio=increase:flags=area,crop=%d:%d,gblur=sigma=%d" % (*BACKDROP, *BACKDROP, BLUR)
        done = subprocess.run(
            ["ffmpeg", "-v", "error", "-i", path, "-vf", filters, "-frames:v", "1", "-f", "rawvideo", "-pix_fmt", "x2bgr10le", "-"],
            capture_output=True,
        )
        if done.returncode or len(done.stdout) != self.backdrop_size:
            print(done.stderr.decode(errors="replace"), file=sys.stderr, flush=True)
            return
        ctypes.memmove(self.backdrop_pixels, done.stdout, self.backdrop_size)
        self.behind = True

    # --- drawing ---------------------------------------------------------------------------------------------

    def push(self) -> Push:
        width, height = self.width_of_picture, self.height_of_picture
        scale = min(self.width / width, self.height / height) if width else 1.0
        return Push(
            screenWidth=self.width, screenHeight=self.height, width=width, height=height, x=width / 2, y=height / 2,
            cos=1.0, sin=0.0, scale=scale, nits=self.nits,
            mode=self.mode, wave=(c_int * 4)(*self.wave), plot=(c_int * 4)(*self.plot), cie=(c_int * 4)(*self.cie),
            white=self.white, shrink=self.shrink, behind=self.behind,
        )

    def run_shader(self, values: Push, width: int, height: int) -> None:
        self.vk.vkCmdPushConstants(self.command, self.layout, u32(COMPUTE), u32(0), u32(ctypes.sizeof(values)), byref(values))
        self.vk.vkCmdDispatch(self.command, u32((width + 7) // 8), u32((height + 7) // 8), u32(1))

    def measure(self, values: Push) -> None:
        """Has the shader measure the picture and mark it in the graphs."""
        start = (u32 * (MEASURES + self.plot[2]))()
        start[1] = 0xFFFFFFFF  # the darkest so far
        ctypes.memmove(self.measured, start, ctypes.sizeof(start))
        self.vk.vkCmdFillBuffer(self.command, self.marks, u64(0), u64(self.marks_size), u32(0))
        cleared = MemoryBarrier(srcAccess=0x1000, dstAccess=0x40)
        self.vk.vkCmdPipelineBarrier(
            self.command, u32(0x1000), u32(0x800), u32(0), u32(1), byref(cleared), u32(0), None, u32(0), None)
        values.stage = 1
        self.run_shader(values, values.width, values.height)
        values.stage = 0
        marked = MemoryBarrier(srcAccess=0x40, dstAccess=0x20 | 0x2000)  # read by the shader and by the program
        self.vk.vkCmdPipelineBarrier(
            self.command, u32(0x800), u32(0x800 | 0x4000), u32(0), u32(1), byref(marked), u32(0), None, u32(0), None)

    def measures(self) -> str:
        """Of the picture last drawn: brightest, average and darkest nits, percent in BT.709, DCI-P3 and BT.2020."""
        words = (u32 * (MEASURES + self.plot[2])).from_address(self.measured.value)
        pixels = self.width_of_picture * self.height_of_picture
        values = [words[0] / 1000, sum(words[MEASURES:]) / 16 / pixels, words[1] / 10000]
        values += [100 * words[at] / pixels for at in (2, 3, 4)]
        return " ".join("%.6f" % value for value in values)

    # --- the graphs' own pictures ---------------------------------------------------------------------------

    def make_graphs(self) -> None:
        """Places the graphs on the screen and reads their pictures, scaled to that size, into one buffer."""
        part = GRAPH_SCALE * self.width
        gap = round(GAP * self.width)
        bottom = round(ABOVE_HINTS * self.height) - gap  # above the hints, by the same gap
        cie = [round(size * part) for size in DIAGRAM_SIZE]
        wave = [round(size * cie[1] / SCALE_SIZE[1]) for size in SCALE_SIZE]
        self.wave = [self.width - gap - wave[0], bottom - wave[1], wave[0], wave[1]]
        self.plot, self.shrink = list(PLOT), part
        self.cie = [gap, bottom - cie[1], cie[0], cie[1]]
        atlas = self.texture(["brightness_histogram_scale"], "scale=%d:%d:flags=area" % (wave[0], wave[1]))
        atlas += self.texture(["cie_1931_black_bg"], "format=rgb24")
        atlas += self.texture(["cie_1931"], "format=rgb24,pad=836:937:50:50")
        atlas += self.texture(["cie_1931_csp_triangle_bt.709"], "format=rgb24")
        self.atlas_size = len(atlas)
        self.atlas, memory = self.make_buffer(self.atlas_size, 0x20, 0x6)
        mapped = ptr()
        self.call("vkMapMemory", self.device, memory, u64(0), u64(self.atlas_size), u32(0), byref(mapped))
        ctypes.memmove(mapped, atlas, self.atlas_size)
        self.marks_size = (PLOT[2] * PLOT[3] + DIAGRAM_SIZE[0] * DIAGRAM_SIZE[1]) * 4
        self.marks, _ = self.make_buffer(self.marks_size, 0x20 | 0x2, 0x1)
        self.tally_size = (MEASURES + self.plot[2]) * 4
        self.tally, memory = self.make_buffer(self.tally_size, 0x20, 0x6)
        self.measured = ptr()
        self.call("vkMapMemory", self.device, memory, u64(0), u64(self.tally_size), u32(0), byref(self.measured))
        self.white = 203.0

    def texture(self, names: list, filters: str) -> bytes:
        inputs = [part for name in names for part in ("-i", os.path.join(TEXTURES, "lilium__%s.png" % name))]
        how = "-filter_complex" if len(names) > 1 else "-vf"
        return subprocess.run(
            ["ffmpeg", "-v", "error", *inputs, how, filters, "-frames:v", "1", "-f", "rawvideo", "-pix_fmt", "rgba", "-"],
            check=True, capture_output=True,
        ).stdout

    def draw(self) -> None:
        """One frame."""
        index = u32()
        self.call("vkAcquireNextImageKHR", self.device, self.swapchain, u64(5_000_000_000), u64(0), self.fence, byref(index))
        self.wait()
        image = self.images[index.value]
        begin = BeginInfo(flags=1)
        self.call("vkBeginCommandBuffer", self.command, byref(begin))
        values = self.push()
        sets = (u64 * 1)(self.set.value)
        self.vk.vkCmdBindPipeline(self.command, u32(1), self.pipeline)
        self.vk.vkCmdBindDescriptorSets(self.command, u32(1), self.layout, u32(0), u32(1), sets, u32(0), None)
        if not self.sdr and values.width:  # an HDR picture's measures are always told
            self.measure(values)
        self.run_shader(values, self.width, self.height)
        written = MemoryBarrier(srcAccess=0x40, dstAccess=0x800)
        self.vk.vkCmdPipelineBarrier(
            self.command, u32(0x800), u32(0x1000), u32(0), u32(1), byref(written), u32(0), None, u32(0), None)
        self.barrier(image, LAYOUT_UNDEFINED, LAYOUT_TRANSFER_DST, 0x1, 0x1000)
        copy = BufferImageCopy(aspect=1, layers=1, width=self.width, height=self.height, depth=1)
        self.vk.vkCmdCopyBufferToImage(self.command, self.target, u64(image), u32(LAYOUT_TRANSFER_DST), u32(1), byref(copy))
        self.barrier(image, LAYOUT_TRANSFER_DST, LAYOUT_PRESENT, 0x1000, 0x2000)
        self.call("vkEndCommandBuffer", self.command)
        commands = (ptr * 1)(self.command)
        submit = SubmitInfo(commandCount=1, commands=ctypes.cast(commands, ptr))
        self.call("vkQueueSubmit", self.queue, u32(1), byref(submit), self.fence)
        self.wait()
        present = PresentInfo(swapchainCount=1, swapchains=ctypes.pointer(self.swapchain), indices=ctypes.pointer(index))
        self.call("vkQueuePresentKHR", self.queue, byref(present))

    def settle(self) -> None:
        for _ in range(3):  # every image of the swapchain, so that nothing older comes back
            self.draw()


def do(screen: Screen, line: str) -> None:
    word, _, rest = line.partition(" ")
    window, under = screen.window, screen.layer
    if word == "blank":
        under.release()
        window.visible(False)
        under.mark_window(window.id, False)
        print("shown", flush=True)
    elif word == "show":
        sdr, mode, width, height, path = rest.split(" ", 4)
        screen.sdr, screen.mode = sdr == "1", int(mode)
        screen.white = under.sdr_nits()
        screen.nits = under.sdr_nits() if screen.sdr else 0.0
        path, _, thumbnail = path.partition("\t")
        screen.load_backdrop(thumbnail)
        if path != screen.path:
            screen.load(path, int(width), int(height))
        held = under.window
        if not held:  # the picture is drawn before the window takes its place
            under.mark_window(window.id, True)
            window.visible(True)
        screen.settle()
        if not held:
            under.take(window.id)
        print("shown %s" % screen.measures() if not screen.sdr else "shown", flush=True)


def main() -> None:
    if sys.argv[1:] == ["size"]:  # the screen's size alone, without opening a window
        x, display = open_display()
        print(x.XDisplayWidth(display, 0), x.XDisplayHeight(display, 0))
        return
    if sys.argv[1:] == ["restore"]:
        layer.Layer().release()
        return
    try:
        screen = Screen()
        print("ready %d %d" % (screen.width, screen.height), flush=True)
        try:
            run(screen)
        finally:
            screen.layer.release()
    except Exception as error:  # the backend is told what it was, and the log has the rest
        print("failed " + json.dumps(errors.of(error, "display").info()), flush=True)
        raise


def run(screen: Screen) -> None:
    """Takes commands as they come, and keeps the window's place as Steam changes things."""
    waiting = b""
    while True:
        screen.layer.follow()
        # Steam changes the HDR gain as the window takes its place, and with its brightness slider.
        if screen.sdr and screen.layer.window and screen.nits != screen.layer.sdr_nits():
            screen.nits = screen.layer.sdr_nits()
            screen.settle()
        ready = select.select([0, screen.layer], [], [], screen.layer.timeout())[0]
        if 0 in ready:
            read = os.read(0, 4096)
            if not read:
                return
            *lines, waiting = (waiting + read).split(b"\n")
            for line in lines:
                do(screen, line.decode())


if __name__ == "__main__":
    main()
