import { ItemPicture } from "../lists/item-picture.js";
import { listed } from "../text/words.js";
import { exitItems } from "./exits.js";
import { ListNote, ListPart, PlaceRow, RowNote } from "./list-parts.js";
import type { MapBoardState } from "./use-map-board.js";

/** What to bring: for the player's quests, and for more ways out. */
export function TakeList({ board }: { board: MapBoardState }) {
  const { take, things, side, map, hasQuests } = board;
  // A Scav's gear isn't chosen.
  const items = side === "scav" ? [] : exitItems(things.exits);
  return (
    <>
      {take.length > 0 ? (
        <ListPart isFirst title="For your quests here">
          <ul className="px-4 py-1.5">
            {take.map(({ key, item, name, questText, countText }) => (
              <li key={key} className="flex min-h-[52px] items-center gap-2.5 py-1.5">
                {item !== null && <ItemPicture item={item} />}
                <span className="min-w-0 flex-1 text-sm leading-[1.25]">
                  <b className="font-semibold">{name}</b>
                  <RowNote>{questText}</RowNote>
                </span>{" "}
                <span className="font-mono text-sm">{countText}</span>
              </li>
            ))}
          </ul>
        </ListPart>
      ) : (
        <ListNote>
          {hasQuests
            ? `Your quests need nothing special on ${map.name}.`
            : "Add your quests and the keys and items they need show up here."}
        </ListNote>
      )}
      {items.length > 0 && (
        <ListPart title="To open more ways out">
          <ul>
            {items.map(({ name, exits }) => (
              <PlaceRow key={name} onPress={null}>
                <span>
                  <b className="font-semibold">{name}</b>
                  <RowNote>{listed(exits, 3)}</RowNote>
                </span>
              </PlaceRow>
            ))}
          </ul>
        </ListPart>
      )}
    </>
  );
}
