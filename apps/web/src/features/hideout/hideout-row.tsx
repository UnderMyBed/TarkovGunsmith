import type { ReactNode } from "react";
import { cn } from "@tarkov/ui";
import { ItemPicture } from "../lists/item-picture.js";
import { ListRow, RowText } from "../lists/list-row.js";
import { rowId } from "./choice.js";
import type { Entry } from "./groups.js";
import type { HideoutView } from "./needs.js";
import { craftRow, itemRow, upgradeRow, type CraftRow, type UpgradeRow } from "./rows.js";
import { StationPicture } from "./station-picture.js";

const TWO_SIDES = {
  upgrade:
    "grid-cols-[2.25rem_minmax(0,1fr)_170px_56px] max-[80.0625rem]:grid-cols-[2.25rem_minmax(0,1fr)_90px_70px] max-[62.5rem]:grid-cols-[2.25rem_minmax(0,1fr)_110px_56px] max-[43.8125rem]:grid-cols-[2.25rem_minmax(0,1fr)_72px]",
  craft:
    "grid-cols-[2.25rem_minmax(0,1fr)_110px_110px] max-[80.0625rem]:grid-cols-[2.25rem_minmax(0,1fr)_90px_100px] max-[43.8125rem]:grid-cols-[2.25rem_minmax(0,1fr)_auto]",
};
const ONE_SIDE =
  "grid-cols-[2.25rem_minmax(0,1fr)_84px] max-[43.8125rem]:grid-cols-[2.25rem_minmax(0,1fr)_auto]";
const NO_SIDE = "grid-cols-[2.25rem_minmax(0,1fr)]";

const PICTURE = "size-9 max-[43.8125rem]:row-span-2";
const SIDE = "text-right text-13 max-[43.8125rem]:col-start-3";
const QUIET = "text-[var(--color-muted-foreground)]";
/** On a phone the two sides are one above the other, and one alone is in the middle. */
const ALONE = "max-[43.8125rem]:row-span-2";
const UPPER = "max-[43.8125rem]:row-start-1 max-[43.8125rem]:self-end";
const LOWER = "max-[43.8125rem]:row-start-2 max-[43.8125rem]:self-start max-[43.8125rem]:text-12";

function Name({ name, more, children }: { name: string; more?: string; children: ReactNode }) {
  return (
    <span className="min-w-0 max-[43.8125rem]:row-span-2">
      <span className="block leading-[1.3]">
        <b className="font-semibold">{name}</b>
        {more && <span className={QUIET}> {more}</span>}
      </span>{" "}
      {children}
    </span>
  );
}

/** What is left to pay. While that loads it has its place already, so that nothing moves. */
function Cost({ row, isWaiting }: { row: UpgradeRow; isWaiting: boolean }) {
  const hasSide = row.progress !== "";
  const className = cn(SIDE, QUIET, hasSide ? LOWER : ALONE);
  const more = (text: string) => (
    // In one piece, so that it goes under a cost it doesn't fit beside.
    <span
      className={cn("inline-block whitespace-pre-wrap", !row.isShort && "max-[62.5rem]:hidden")}
    >
      {text}
    </span>
  );
  if (isWaiting && row.hasCost) {
    return (
      <span aria-hidden className={cn(className, "invisible")}>
        ₽000,000{more(row.isShort ? ` + ${row.more}` : " to go")}
      </span>
    );
  }
  return (
    <span className={className}>
      {row.cost}
      {more(row.more)}
    </span>
  );
}

function UpgradeCells({ row, isWaiting }: { row: UpgradeRow; isWaiting: boolean }) {
  return (
    <>
      {(row.hasCost || row.more !== "") && <Cost row={row} isWaiting={isWaiting} />}{" "}
      {row.progress !== "" && (
        <span
          className={cn(
            SIDE,
            row.hasCost || row.more !== "" ? UPPER : ALONE,
            row.state === "ready"
              ? "text-[var(--color-better)]"
              : "text-[var(--color-foreground-2)]",
          )}
        >
          {row.progress}
        </span>
      )}
    </>
  );
}

const TONE: Readonly<Record<CraftRow["tone"], string>> = {
  profit: "text-[var(--color-better)]",
  loss: "text-[var(--color-worse)]",
  none: QUIET,
};

function CraftCells({ row }: { row: CraftRow }) {
  const isPriced = row.profit !== "";
  return (
    <>
      <span className={cn(SIDE, QUIET, isPriced ? LOWER : ALONE)}>{row.time}</span>{" "}
      {isPriced && <span className={cn(SIDE, UPPER, TONE[row.tone])}>{row.profit}</span>}
    </>
  );
}

/** What a row holds, and the columns it takes. */
function cellsOf(view: HideoutView, entry: Entry, isWanted: boolean, isWaiting: boolean) {
  if (entry.kind === "upgrade") {
    const row = upgradeRow(view, entry.upgrade);
    const { station } = entry.upgrade;
    const sides = Number(row.hasCost || row.more !== "") + Number(row.progress !== "");
    return {
      columns: [NO_SIDE, ONE_SIDE, TWO_SIDES.upgrade][sides]!,
      cells: (
        <>
          <StationPicture picture={station.picture} className={PICTURE} />
          <Name name={station.name} more={row.level}>
            <RowText isLocked={row.state === "locked"} isLong>
              {row.text}
            </RowText>
          </Name>{" "}
          <UpgradeCells row={row} isWaiting={isWaiting} />
        </>
      ),
    };
  }
  if (entry.kind === "craft") {
    const row = craftRow(view, entry.craft, isWanted);
    return {
      columns: row.profit === "" ? ONE_SIDE : TWO_SIDES.craft,
      cells: (
        <>
          <ItemPicture item={entry.craft.makes.item} className={PICTURE} />
          <Name name={row.name}>
            <RowText isLocked={row.isLocked}>{row.text}</RowText>
          </Name>{" "}
          <CraftCells row={row} />
        </>
      ),
    };
  }
  const row = itemRow(view, entry.item);
  return {
    columns: row.progress === "" ? NO_SIDE : ONE_SIDE,
    cells: (
      <>
        <ItemPicture item={entry.item} className={PICTURE} />
        <Name name={row.name}>
          <RowText isLocked={false}>{row.text}</RowText>
        </Name>{" "}
        {row.progress !== "" && (
          <span className={cn(SIDE, ALONE, "text-[var(--color-foreground-2)]")}>
            {row.progress}
          </span>
        )}
      </>
    ),
  };
}

/** One upgrade, craft or item. Its details can open under it. */
export function HideoutRow({
  view,
  group,
  entry,
  isOpen,
  inline,
  isWaiting,
  onPress,
  onDetails,
  children,
}: {
  view: HideoutView;
  /** The id of the group it is in. */
  group: string;
  entry: Entry;
  isOpen: boolean;
  inline: boolean;
  /** Whether prices are on their way. */
  isWaiting: boolean;
  onPress: (button: HTMLElement) => void;
  onDetails: () => void;
  children: ReactNode;
}) {
  const { columns, cells } = cellsOf(view, entry, group === "wanted", isWaiting);
  return (
    <ListRow
      id={rowId(group, entry)}
      isOpen={isOpen}
      inline={inline}
      columns={columns}
      onPress={onPress}
      onDetails={onDetails}
      details={children}
    >
      {cells}
    </ListRow>
  );
}
