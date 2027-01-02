import { Segments } from "../hideout/segments.js";
import { noExitsText, type ExitRow } from "./exits.js";
import { ListNote, ListPart, PlaceRow, RowNote } from "./list-parts.js";
import { MarkShape } from "./mark-shape.js";
import { isSelected, type Selection } from "./selection.js";
import { floorText } from "./step-text.js";
import type { MapBoardState } from "./use-map-board.js";

/** The ways out for the side the player is on, and on to other maps. */
export function ExitList({ board }: { board: MapBoardState }) {
  const { things, map, mode, side, selection } = board;
  const { exits, transits } = things;
  /** What pressing a row does. Without a map there is nothing to show it on. */
  const press = (one: Selection) => (map.drawing === null ? null : () => board.pick(one));
  const rows = (some: readonly ExitRow[]) => (
    <ul>
      {some.map(({ id, name, need, floor }) => {
        const one = { kind: "exit", id } as const;
        const on = floorText(map.drawing, floor);
        return (
          <PlaceRow key={id} isOn={isSelected(selection, one)} onPress={press(one)}>
            <span aria-hidden>
              <MarkShape kind="exit" isMarked={need !== ""} />
            </span>
            <span className="min-w-0 flex-1">
              {name}
              {need !== "" && <RowNote isNeed>{need}</RowNote>}
              {on !== "" && <RowNote>{on}</RowNote>}
            </span>
          </PlaceRow>
        );
      })}
    </ul>
  );
  const open = exits.filter(({ need }) => need === "");
  const others = exits.filter(({ need }) => need !== "");
  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 text-13 text-[var(--color-foreground-2)]">
        <p className="flex-1 basis-28">
          {exits.length > 0 && "Only some are open each raid. In raid, double-tap O to see yours."}
        </p>
        <Segments
          label="You are playing"
          segments={[
            { value: "pmc", label: "PMC" },
            { value: "scav", label: "Scav" },
          ]}
          value={side}
          className="shrink-0 [&>button]:px-3.5"
          onPick={board.pickSide}
        />
      </div>
      {mode === "season" && exits.length > 0 && (
        <ListNote isWarning>
          Co-op ways out are closed this season, and some others have season rules we can’t see.
          Check in raid.
        </ListNote>
      )}
      {open.length > 0 && <ListPart title="Nothing needed that we know of">{rows(open)}</ListPart>}
      {others.length > 0 && <ListPart title="Something to do or bring">{rows(others)}</ListPart>}
      {transits.length > 0 && (
        <ListPart title="On to another map">
          <ul>
            {transits.map(({ to, name, need }) => {
              const one = { kind: "transit", to } as const;
              return (
                <PlaceRow key={to} isOn={isSelected(selection, one)} onPress={press(one)}>
                  <span aria-hidden>
                    <MarkShape kind="transit" />
                  </span>
                  <span className="min-w-0 flex-1">
                    {name}
                    {need !== "" && <RowNote isNeed>{need}</RowNote>}
                  </span>
                </PlaceRow>
              );
            })}
          </ul>
        </ListPart>
      )}
      {exits.length === 0 && <ListNote>{noExitsText(map, mode)}</ListNote>}
    </>
  );
}
