// The bar along the bottom in mobile mode: buttons of an icon alone; its words are what it is called. It is there only while there is
// something to do with it, which is for the view that shows it to say.
export interface BarItem {
  icon: string; // the d of it, as in icons.ts
  label: string;
  on?: boolean; // a toggle that is on
  onPress(): void;
}

export function MobileBar({ items }: { items: BarItem[] }) {
  return (
    <footer className="mobile-bar">
      {items.map(({ icon, label, on, onPress }) => (
        <button key={label} className={`mobile-bar__button ${on ? "is-on" : ""}`} aria-label={label} title={label} aria-pressed={on} onClick={onPress}>
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
            <path d={icon} />
          </svg>
        </button>
      ))}
    </footer>
  );
}
