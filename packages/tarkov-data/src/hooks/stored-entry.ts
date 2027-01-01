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
  /** Tells every reader in this page. Writing does not, so two entries can change as one. */
  readonly changed: () => void;
  /** Follows the entry here and in other tabs. Returns the unsubscribe. */
  readonly subscribe: (listener: () => void) => () => void;
}

export function createStoredEntry(key: string): StoredEntry {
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

  return {
    read: () => (held === null ? stored() : held.raw),
    stored,
    isStored: () => held === null,
    hold,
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
    changed() {
      for (const listener of listeners) listener();
    },
    subscribe(listener) {
      // The event fires only in the tabs that did not write.
      const onStorage = (event: StorageEvent) => {
        if (event.key !== null && event.key !== key) return;
        held = null;
        listener();
      };
      listeners.add(listener);
      window.addEventListener("storage", onStorage);
      return () => {
        listeners.delete(listener);
        window.removeEventListener("storage", onStorage);
      };
    },
  };
}
