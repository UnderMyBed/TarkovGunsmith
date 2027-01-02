/**
 * Whether the player has gone on from setting their levels, which a hideout with nothing built
 * can't say. It is no progress of theirs, so it is kept apart from that.
 */
const KEY = "tg:hideout-seen";

export function isSeen(): boolean {
  try {
    return window.localStorage.getItem(KEY) !== null;
  } catch {
    return false;
  }
}

export function setSeen(): void {
  try {
    window.localStorage.setItem(KEY, "yes");
  } catch {
    // Storage is full or off: the page starts with the levels again next time.
  }
}
