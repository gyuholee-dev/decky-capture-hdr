// What the page is running in, for the parts of the interface that differ by it. It is settled as the page comes up.

// Mobile mode is a phone or a tablet, by the kind of device alone: what is plugged into it is not asked. The page is
// served over plain http, where a browser gives no userAgentData, so it goes by the name the browser gives itself.
const name = navigator.userAgent;
const detected =
  /iPhone|iPad|iPod|Android/.test(name) ||
  // An iPad asking for pages as a Mac does, and an Android tablet asking as a desktop: they have a screen to touch,
  // and touch is what they are mainly used by.
  (/Macintosh|Linux/.test(name) && navigator.maxTouchPoints > 1 && matchMedia("(pointer: coarse)").matches);

// For working on the interface on a PC: `?mobile=1` in the address sets the mode, `?mobile=0` unsets it, and the
// browser remembers which until `?mobile=auto` gives it back to the device.
const asked = new URLSearchParams(location.search).get("mobile");
if (asked === "1" || asked === "0") localStorage.setItem("capturehdr-mobile", asked);
else if (asked) localStorage.removeItem("capturehdr-mobile");
const set = localStorage.getItem("capturehdr-mobile");
const mobile = set ? set === "1" : detected;

export const env = { mobile } as const;

// For the styles, too: `html[data-mobile]`.
document.documentElement.toggleAttribute("data-mobile", mobile);
