import { useState } from "react";
import {
  readHideoutLog,
  setHideoutLog,
  type HideoutLog,
  type HideoutStation,
  type PriceGate,
} from "@tarkov/data";
import type { HideoutBook, ItemCount, Upgrade } from "./book.js";
import { buildUpgrade, setStationLevel, undoChange, type HideoutChange } from "./changes.js";
import { setItemCount, tickItem, type TickMemory } from "./counts.js";
import type { HideoutInput } from "./player.js";

/** A change the page tells about, and where it was made. */
export interface ToldChange {
  readonly told: HideoutChange;
  readonly station: string;
  /** The upgrade it was made from, or `null` on Your levels. */
  readonly from: Upgrade | null;
  /** Whether the button pressed is still there. */
  readonly keepsFocus: boolean;
}

/** Everything that writes the player's hideout. Each works from what is stored at that moment. */
export function useHideoutChanges(book: HideoutBook, gate: PriceGate) {
  const [change, setChange] = useState<ToldChange | null>(null);
  const [memory, setMemory] = useState<TickMemory>({});

  const tell = (
    make: (input: HideoutInput) => HideoutChange,
    about: Omit<ToldChange, "told">,
  ): HideoutLog => {
    const told = make({ book, gate, log: readHideoutLog().log });
    setHideoutLog(told.log);
    setMemory({});
    setChange({ ...about, told });
    return told.log;
  };

  return {
    change,
    close: () => setChange(null),
    build: (upgrade: Upgrade) =>
      tell((input) => buildUpgrade(input, upgrade), {
        station: upgrade.station.slug,
        from: upgrade,
        keepsFocus: false,
      }),
    setLevel: (station: HideoutStation, level: number, from: Upgrade | null) =>
      tell((input) => setStationLevel(input, station, level), {
        station: station.slug,
        from,
        keepsFocus: true,
      }),
    undo: () => {
      if (change === null) return;
      setHideoutLog(undoChange(book, readHideoutLog().log, change.told.undo));
      setMemory({});
      setChange(null);
    },
    setCount: ({ key }: ItemCount, next: (count: number) => number) => {
      const { log } = readHideoutLog();
      setHideoutLog(setItemCount(log, key, next(log.items[key] ?? 0)));
      setMemory(({ [key]: _, ...others }) => others);
      setChange(null);
    },
    tick: ({ key, count }: ItemCount) => {
      const ticked = tickItem(readHideoutLog().log, memory, key, count);
      setHideoutLog(ticked.log);
      setMemory(ticked.memory);
      setChange(null);
    },
  };
}
