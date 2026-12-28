"""Shows HDR pictures over the whole screen in Game Mode.

Steam's own pages are SDR, so an HDR screenshot needs a window of its own: an X11 window with an HDR10 Vulkan
swapchain (through gamescope's WSI layer), marked as an external overlay so gamescope draws it above Steam. The
window takes no input; whoever starts it keeps handling the buttons.

Run as a program with the system's python3. It first answers "ready WIDTH HEIGHT" with the screen's size, then reads "TOP BOTTOM RIGHT PATH"
lines: the shares of the screen to leave see-through and the path of a raw picture (WIDTH x HEIGHT pixels, ffmpeg's
x2bgr10le with PQ BT.2020 values). It shows the picture of each such line and answers "shown". The line "blank" empties the window, which then waits out of sight (it is
fully transparent until the first picture too). It ends when standard input closes.
"""
from __future__ import annotations

import ctypes
import sys
from ctypes import POINTER, byref, c_char_p, c_float, c_int, c_long, c_uint32, c_uint64, c_ulong, c_void_p

u32, u64, ptr = c_uint32, c_uint64, c_void_p

FORMAT_A2B10G10R10 = 64
COLOR_SPACE_HDR10_ST2084 = 1000104008
LAYOUT_UNDEFINED, LAYOUT_TRANSFER_DST, LAYOUT_PRESENT = 0, 7, 1000001002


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


CARDINAL = 6  # an X atom that is always the same


def open_display():
    """libX11 and a connection to the display."""
    x = ctypes.CDLL("libX11.so.6")
    x.XOpenDisplay.restype = ptr
    x.XDisplayWidth.argtypes = x.XDisplayHeight.argtypes = [ptr, c_int]
    display = x.XOpenDisplay(None)
    if not display:
        raise RuntimeError("cannot open the X display")
    return x, display


class Window:
    """The X11 window: as large as the screen, above Steam, without input, out of sight at first."""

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
        self._property(b"GAMESCOPE_EXTERNAL_OVERLAY", [1])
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
        """A window gamescope sees as fully transparent is not painted, and leaves the external overlay's place to
        others (Steam's performance overlay)."""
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
            raise RuntimeError("the screen offers no HDR10 output")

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

        size = width * height * 4
        self.buffer = self.create("vkCreateBuffer", BufferInfo(size=size, usage=0x1), u64, self.device)
        needed = Requirements()
        vk.vkGetBufferMemoryRequirements(self.device, self.buffer, byref(needed))
        properties = MemoryProperties()
        vk.vkGetPhysicalDeviceMemoryProperties(physical, byref(properties))
        kind = next(i for i in range(properties.typeCount) if needed.types >> i & 1 and properties.types[i].flags & 0x6 == 0x6)
        memory = self.create("vkAllocateMemory", AllocateInfo(size=needed.size, type=kind), u64, self.device)
        self.call("vkBindBufferMemory", self.device, self.buffer, memory, u64(0))
        self.pixels = ptr()
        self.call("vkMapMemory", self.device, memory, u64(0), u64(size), u32(0), byref(self.pixels))
        self.size = size

        self.pool = self.create("vkCreateCommandPool", PoolInfo(flags=0x2, family=0), u64, self.device)
        self.command = ptr()
        wanted = CommandInfo(pool=self.pool.value, level=0, count=1)
        self.call("vkAllocateCommandBuffers", self.device, byref(wanted), byref(self.command))
        self.fence = self.create("vkCreateFence", FenceInfo(), u64, self.device)

    def call(self, name: str, *arguments) -> None:
        result = getattr(self.vk, name)(*arguments)
        if result not in (0, 1000001003):  # success, or a swapchain that is merely not ideal
            raise RuntimeError("%s returned %d" % (name, result))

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

    def show(self, raw: bytes) -> None:
        if len(raw) != self.size:
            raise RuntimeError("the picture has the wrong size")
        ctypes.memmove(self.pixels, raw, self.size)
        for _ in range(3):  # every image of the swapchain, so that nothing older comes back
            index = u32()
            self.call("vkAcquireNextImageKHR", self.device, self.swapchain, u64(5_000_000_000), u64(0), self.fence, byref(index))
            self.wait()
            image = self.images[index.value]
            begin = BeginInfo(flags=1)
            self.call("vkBeginCommandBuffer", self.command, byref(begin))
            self.barrier(image, LAYOUT_UNDEFINED, LAYOUT_TRANSFER_DST, 0x1, 0x1000)
            copy = BufferImageCopy(aspect=1, layers=1, width=self.width, height=self.height, depth=1)
            self.vk.vkCmdCopyBufferToImage(self.command, self.buffer, u64(image), u32(LAYOUT_TRANSFER_DST), u32(1), byref(copy))
            self.barrier(image, LAYOUT_TRANSFER_DST, LAYOUT_PRESENT, 0x1000, 0x2000)
            self.call("vkEndCommandBuffer", self.command)
            commands = (ptr * 1)(self.command)
            submit = SubmitInfo(commandCount=1, commands=ctypes.cast(commands, ptr))
            self.call("vkQueueSubmit", self.queue, u32(1), byref(submit), self.fence)
            self.wait()
            present = PresentInfo(swapchainCount=1, swapchains=ctypes.pointer(self.swapchain), indices=ctypes.pointer(index))
            self.call("vkQueuePresentKHR", self.queue, byref(present))


def see_through(data: bytes, width: int, height: int, top: float, bottom: float, right: float) -> bytes:
    """Empties the parts where Steam's own drawing is to be seen (all-zero pixels are see-through). The window
    itself cannot be made smaller instead: gamescope keeps an overlay window as large as the screen."""
    if not (top or bottom or right):
        return data
    row = width * 4
    kept = row - int(width * right) * 4
    first, end = int(height * top + 0.5), height - int(height * bottom + 0.5)
    rest = bytes(row - kept)
    middle = b"".join(data[y * row : y * row + kept] + rest for y in range(first, end))
    return bytes(first * row) + middle + bytes((height - end) * row)


def main() -> None:
    if sys.argv[1:] == ["size"]:  # the screen's size alone, without opening a window
        x, display = open_display()
        print(x.XDisplayWidth(display, 0), x.XDisplayHeight(display, 0))
        return
    screen = Screen()
    print("ready %d %d" % (screen.width, screen.height), flush=True)
    for line in sys.stdin:
        if line.rstrip("\n") == "blank":
            screen.window.visible(True)  # the empty frame has to reach the screen before the window is put away
            screen.show(bytes(screen.size))
            screen.window.visible(False)
        else:
            top, bottom, right, path = line.rstrip("\n").split(" ", 3)
            with open(path, "rb") as handle:
                data = handle.read()
            screen.window.visible(True)
            screen.show(see_through(data, screen.width, screen.height, float(top), float(bottom), float(right)))
        print("shown", flush=True)


if __name__ == "__main__":
    main()
