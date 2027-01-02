import type { HideoutStation } from "@tarkov/data";
import { Segments } from "./segments.js";
import { levelChoices } from "./stations.js";

/** The levels of one station, the player's own marked. */
export const LevelPicker = ({
  station,
  level,
  onId,
  onPick,
}: {
  station: HideoutStation;
  level: number;
  onId?: string;
  onPick: (level: number, button: HTMLElement) => void;
}) => (
  <Segments
    label={`${station.name} level`}
    segments={levelChoices(station).map((value) => ({
      value,
      label: String(value),
      name: `${station.name} level ${value}`,
    }))}
    value={level}
    onId={onId}
    isEven
    className="w-full min-w-0 flex-1"
    onPick={(next, button) => next !== level && onPick(next, button)}
  />
);
