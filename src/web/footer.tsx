// The bar of button hints along the bottom, like that of Steam's pages. A hint is also pressed with the pointer.
import { ARROWS } from "./icons";
import { Button, KEYS } from "./keys";

// A button of the controller, or else keys of the keyboard (and the mouse) used together. Without `onPress` it only
// says what they do.
export type Hint = ({ button: Button; keys?: never } | { button?: never; keys: string[] }) & {
  label: string;
  onPress?(): void;
};

// What stands on a key's cap, for the keys whose codes do not say it.
const NAMES: Record<string, string> = { Enter: "Enter", Escape: "Esc", Delete: "Del" };

// A key, drawn as one: an arrow key by its arrow, another by its name.
function Cap({ name }: { name: string }) {
  return (
    <kbd className="footer__icon" aria-label={name}>
      {ARROWS[name] ? (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
          <path d={ARROWS[name]} />
        </svg>
      ) : (
        name
      )}
    </kbd>
  );
}

// The keyboard key a button is on (keys.ts).
export function KeyIcon({ button }: { button: Button }) {
  const code = KEYS[button][0];
  return <Cap name={NAMES[code] ?? (ARROWS[code] ? code : code.replace(/^Key/, ""))} />;
}

export function Footer({ hints }: { hints: Hint[] }) {
  return (
    <footer className="footer">
      {hints.map(({ button, keys, label, onPress }) => {
        const words = (
          <>
            {button ? <KeyIcon button={button} /> : <span className="footer__keys">{keys!.map((key) => <Cap key={key} name={key} />)}</span>}
            {label}
          </>
        );
        const id = button ?? keys!.join("+");
        return onPress ? (
          // The pointer leaves the focus where it is, so that Space stays the A button.
          <button key={id} className="footer__key" tabIndex={-1} onMouseDown={(event) => event.preventDefault()} onClick={onPress}>
            {words}
          </button>
        ) : (
          <span key={id} className="footer__key">
            {words}
          </span>
        );
      })}
    </footer>
  );
}
