import { useEffect, useRef, useState, type RefObject } from "react";
import type { AmmoData } from "@tarkov/data";
import { Card, Input, cn } from "@tarkov/ui";
import { caliberName } from "../builds/calibers.js";
import { dataDate } from "../nav/data-date.js";
import { PAGE } from "../nav/page.js";
import { ProfileNotice } from "../profile/profile-notice.js";
import { costText, countText, hitsText } from "./ammo-text.js";
import { AmmoTitle } from "./ammo-title.js";
import { Answer } from "./answer.js";
import { hitUnit } from "./evaluate.js";
import { RoundDetails } from "./round-details.js";
import { rowButtonId } from "./round-row.js";
import { RoundsTable } from "./rounds-table.js";
import { Scenario } from "./scenario.js";
import { targetOf } from "./armor.js";
import { useAmmoBoard, type AmmoBoardState } from "./use-ammo-board.js";

/** The page once its data is in: what you shoot and at whom, the best round for it, and the rest. */
export function AmmoBoard({
  data,
  caliber,
  title,
}: {
  data: AmmoData;
  /** The caliber the page's address names. */
  caliber?: string | undefined;
  title: RefObject<HTMLHeadingElement | null>;
}) {
  const board = useAmmoBoard(data, caliber);
  const goTo = useGoToRow();
  const target = targetOf(board.armor, data, board.condition);
  const details = board.open && (
    <RoundDetails row={board.open} target={target} gate={board.gate} inline={board.inline} />
  );
  return (
    <div className={cn(PAGE, "max-lg:gap-2.5")}>
      <div className="flex items-center justify-between gap-4">
        <AmmoTitle ref={title} />
        <Input
          type="search"
          aria-label="Search all rounds"
          placeholder="Search all rounds"
          value={board.search}
          onChange={(e) => board.setSearch(e.target.value)}
          className="h-11 w-[300px] max-sm:w-[180px]"
        />
      </div>
      <ProfileNotice>
        Everything a trader sells counts as unlocked. Set your level to see what you can buy.
      </ProfileNotice>
      <Scenario board={board} data={data} />
      {board.answer && (
        <Answer
          answer={board.answer}
          caliber={caliberName(board.caliber)}
          gate={board.gate}
          hasProfile={board.hasProfile}
          onOpen={(id) => {
            board.reveal(id);
            if (board.inline) goTo(id, "start");
          }}
        />
      )}
      {board.explosives && (
        <Card className="px-4 py-3 text-sm max-sm:px-3">{explosiveText(board.explosives)}</Card>
      )}
      <p role="status" className="sr-only">
        {announcement(board)}
      </p>
      <p role="status" className="sr-only">
        {countText(board)}
      </p>
      <div className="grid items-start gap-4 xl:grid-cols-[minmax(0,1fr)_332px] min-[87.5rem]:grid-cols-[minmax(0,1fr)_372px]">
        <RoundsTable
          board={board}
          details={board.inline ? details : null}
          onShowAll={() => {
            const next = board.list[board.shown.length];
            board.showAll();
            if (next) goTo(next.round.id, "nearest");
          }}
        />
        {!board.inline && details && (
          <Card role="region" aria-label="Round details" className="sticky top-4 p-4">
            {details}
          </Card>
        )}
      </div>
      <footer className="flex flex-wrap justify-between gap-x-6 gap-y-2 text-12 text-[var(--color-muted-foreground)]">
        <p>
          “To kill” is how many chest hits it takes until they’re more likely dead than not, at 85
          health. It’s an estimate from community formulas, not measured in the current patch.
        </p>
        <p>Data and prices from tarkov.dev, {dataDate(data.dataAsOf)}.</p>
      </footer>
    </div>
  );
}

const explosiveText = (explosives: "all" | "most") =>
  `${explosives === "all" ? "These" : "Most of these"} explode, so hits to kill don’t apply.`;

/** What changed above the table, for a screen reader. */
function announcement({ answer, explosives, hasProfile }: AmmoBoardState): string {
  if (explosives !== null) return explosiveText(explosives);
  if (answer === null) return "";
  const label = hasProfile ? "Best you can buy now" : "Best a trader sells";
  const { best } = answer;
  if (best === null) return `${label}: nothing.`;
  const hits = best.kill?.hitsToKill ?? null;
  const kills = `${hitsText(best)} ${hitUnit(best.round, hits)} to kill`;
  const said = [best.round.shortName, kills, best.access.text, costText(best.access)];
  return `${label}: ${said.filter(Boolean).join(", ")}.`;
}

/** Moves to a round's row once it is drawn: focus with it, since what was pressed is elsewhere. */
function useGoToRow() {
  const [request, setRequest] = useState<{ id: string; block: ScrollLogicalPosition } | null>(null);
  const done = useRef(request);
  useEffect(() => {
    if (request === null || done.current === request) return;
    done.current = request;
    const button = document.getElementById(rowButtonId(request.id));
    button?.focus({ preventScroll: true });
    button?.closest("[role=row]")?.scrollIntoView?.({ block: request.block });
  }, [request]);
  return (id: string, block: ScrollLogicalPosition) => setRequest({ id, block });
}
