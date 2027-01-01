/** One `localStorage` entry that pages read and follow. */
export interface StoredEntry {
  /** The entry as the page has it: what was last held, or else what is stored. */
  readonly read: () => string | null;
  /** What the browser has stored, whatever is held. */
  readonly stored: () => string | null;
  /** Whether the browser has the entry as the page does. */
  readonly isStored: () => boolean;
  /** Stores it, or removes it with `null`. Refused (storage full or off), it is held instead. */
  readonly write: (raw: string | null) => boolean;
  /** Keeps it for as long as the page is open, and leaves what is stored alone. */
  readonly hold: (raw: string | null) => void;
  /** Goes back to what is stored. */
  readonly drop: () => void;
  /** Tells every reader in this page. Writing does not, so two entries can change as one. */
  readonly changed: () => void;
  /** Follows the entry here and in other tabs. Returns the unsubscribe. */
  readonly subscribe: (listener: () => void) => () => void;
}

/** `onElsewhere` runs when another tab has changed the entry, before readers are told. */
export function createStoredEntry(key: string, onElsewhere?: () => void): StoredEntry {
  let held: { readonly raw: string | null } | null = null;
  const listeners = new Set<() => void>();

  const stored = () => {
    try {
      return window.localStorage.getItem(key);
    } catch {
      // localStorage itself threw (disabled, or blocked by policy).
      return null;
    }
  };
  const hold = (raw: string | null) => {
    held = { raw };
  };

  const drop = () => {
    held = null;
  };
  const changed = () => {
    for (const listener of listeners) listener();
  };

  // Listened to for as long as the page is open, whether or not anything reads the entry: what is
  // held must never be written over what another tab stored since. The event fires only in the
  // tabs that did not write. A Worker imports this too, and has no window.
  if (typeof window !== "undefined") {
    window.addEventListener("storage", (event) => {
      if (event.key !== null && event.key !== key) return;
      drop();
      onElsewhere?.();
      changed();
    });
  }

  return {
    read: () => (held === null ? stored() : held.raw),
    stored,
    isStored: () => held === null,
    hold,
    drop,
    changed,
    write(raw) {
      try {
        if (raw === null) window.localStorage.removeItem(key);
        else window.localStorage.setItem(key, raw);
      } catch {
        hold(raw);
        return false;
      }
      held = null;
      return true;
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  };
}
