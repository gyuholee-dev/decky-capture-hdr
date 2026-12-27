import { gamepadDialogClasses, gamepadSliderClasses } from "@decky/ui";
import { useEffect, useRef } from "react";

// Steam scrolls a focused row into view only until its top edge shows; this much space is kept below it.
const SCROLL_PADDING = "16px";

// A slider's value ("280 nits") is never cut short with "...": its column keeps the width of its text, and the
// label beside it gives way instead. Steam's class names are looked up by their names, as the hashes change.
// (DescriptionValueText, the element that carries the "...", is missing from the library's type.)
const sliderClasses = gamepadSliderClasses as Record<string, string> | undefined;
const KEEP_SLIDER_VALUE = [sliderClasses?.DescriptionValue, sliderClasses?.DescriptionValueText]
  .filter(Boolean)
  .map((name) => `.screenshotpro-marker + * .${name} { min-width: max-content !important; flex-shrink: 0 !important; }`)
  .join(" ");

// Every label and value in the panel stays on one line. Only explanations wrap (see KeepAll). Steam's own class
// for a row's label is named too, in case it sets how it wraps itself.
const fieldClasses = gamepadDialogClasses as Record<string, string> | undefined;
const NO_WRAP = [".screenshotpro-marker + *", fieldClasses?.FieldLabel && `.screenshotpro-marker + * .${fieldClasses.FieldLabel}`]
  .filter(Boolean)
  .join(", ");

// Sets the scroll padding on the panel's scrolling container while the panel is shown.
export function ScrollPadding() {
  const marker = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    let element: HTMLElement | null = marker.current?.parentElement ?? null;
    while (element && !/(auto|scroll)/.test(getComputedStyle(element).overflowY)) element = element.parentElement;
    if (!element) return;
    const scroller = element;
    const previous = scroller.style.scrollPaddingBottom;
    scroller.style.scrollPaddingBottom = SCROLL_PADDING;
    return () => {
      scroller.style.scrollPaddingBottom = previous;
    };
  }, []);
  // Steam leaves 24px under every panel section and draws a line under its last row. Here the panel ends 16px
  // under the last button instead: the row already has 10px of padding, and 6px more goes on the section.
  return (
    <>
      <style>
        {/* The section's own bottom margin, and the line Steam draws under its last row. */
        ".screenshotpro-marker + * { margin-bottom: 0 !important; padding-bottom: 6px !important; } .screenshotpro-marker + * > :last-child > :last-child::after { display: none !important; }"}
      </style>
      <style>{KEEP_SLIDER_VALUE}</style>
      <style>{`${NO_WRAP} { white-space: nowrap; }`}</style>
      <span ref={marker} className="screenshotpro-marker" style={{ display: "none" }} />
    </>
  );
}
