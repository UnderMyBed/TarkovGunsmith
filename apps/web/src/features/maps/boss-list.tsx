import { ListNote, ListPart, PlaceRow, RowNote } from "./list-parts.js";
import { isSelected } from "./selection.js";
import type { MapBoardState } from "./use-map-board.js";

/** Who can be in the raid, how likely, and where. */
export function BossList({ board }: { board: MapBoardState }) {
  const { things, map, selection } = board;
  if (things.bosses.length === 0) return <ListNote>No boss on this map.</ListNote>;
  return (
    <ListPart isFirst title="Chance to be in your raid, and where">
      <ul>
        {things.bosses.map(({ name, text, chanceText, places }) => {
          const one = { kind: "boss", name, all: [name] } as const;
          const isOnMap = map.drawing !== null && places.length > 0;
          return (
            <PlaceRow
              key={name}
              isOn={isSelected(selection, one)}
              onPress={isOnMap ? () => board.pick(one) : null}
            >
              <span className="min-w-0 flex-1">
                <b className="font-semibold">{name}</b>
                <RowNote>{text}</RowNote>
              </span>{" "}
              <span className="font-mono text-sm">{chanceText}</span>
            </PlaceRow>
          );
        })}
      </ul>
    </ListPart>
  );
}
