// A select of the page's own: the list it opens is drawn here, not by the system. A pointer or the keyboard works it;
// the keys it takes do not reach the page's.
import { KeyboardEvent, useEffect, useRef, useState } from "react";

import { CHECK, CHEVRON_DOWN } from "./icons";

export interface Option {
  value: string;
  label: string;
}

const Icon = ({ path }: { path: string }) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d={path} />
  </svg>
);

export function Select({ value, options, title, onChange }: { value: string; options: Option[]; title?: string; onChange(value: string): void }) {
  const [open, setOpen] = useState(false);
  const [at, setAt] = useState(0); // the option the keys or the pointer are on
  const button = useRef<HTMLButtonElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const chosen = Math.max(options.findIndex((option) => option.value === value), 0);
  useEffect(() => {
    if (open) (list.current?.children[at] as HTMLElement | undefined)?.scrollIntoView({ block: "nearest" });
  }, [open, at]);

  const show = () => {
    setAt(chosen);
    setOpen(true);
  };
  const choose = (index: number) => {
    setOpen(false);
    if (options[index]) onChange(options[index].value);
  };
  const key = (event: KeyboardEvent) => {
    if (event.ctrlKey || event.altKey || event.metaKey) return;
    const opens = ["Enter", "NumpadEnter", "Space", "ArrowUp", "ArrowDown"].includes(event.code);
    if (!open) {
      if (event.code === "Escape") button.current?.blur();
      else if (opens) show();
      else return;
    } else if (event.code === "ArrowUp" || event.code === "ArrowDown") {
      setAt((from) => Math.min(Math.max(from + (event.code === "ArrowUp" ? -1 : 1), 0), options.length - 1));
    } else if (event.code === "Home" || event.code === "End") {
      setAt(event.code === "Home" ? 0 : options.length - 1);
    } else if (opens) {
      choose(at);
    } else if (event.code === "Escape") {
      setOpen(false);
    } else if (event.code === "Tab") {
      return setOpen(false);
    }
    event.preventDefault();
    event.stopPropagation();
  };

  return (
    <div className="select" onKeyDown={key} onBlur={(event) => event.currentTarget.contains(event.relatedTarget) || setOpen(false)}>
      <button
        ref={button}
        type="button"
        className="select__button"
        title={title}
        role="combobox"
        aria-expanded={open}
        // Not every browser focuses a clicked button, and leaving the focus is what closes the list.
        onClick={() => {
          button.current?.focus();
          if (open) setOpen(false);
          else show();
        }}
      >
        <span className="select__label">{options[chosen]?.label}</span>
        <Icon path={CHEVRON_DOWN} />
      </button>
      {open && (
        <div className="select__list" role="listbox" ref={list}>
          {options.map((option, index) => (
            <button
              key={option.value}
              type="button"
              tabIndex={-1}
              role="option"
              aria-selected={index === chosen}
              className={`select__option ${index === at ? "is-at" : ""}`}
              onMouseDown={(event) => event.preventDefault()}
              onMouseEnter={() => setAt(index)}
              onClick={() => {
                choose(index);
                // Chosen with the pointer: the keys are the page's again.
                button.current?.blur();
              }}
            >
              <span className="select__mark">{index === chosen && <Icon path={CHECK} />}</span>
              <span className="select__label">{option.label}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
