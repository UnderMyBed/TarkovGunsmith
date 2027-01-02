import { useMemo } from "react";
import { Link } from "@tanstack/react-router";
import type { AmmoData, PriceGate } from "@tarkov/data";
import { costText } from "../ammo/ammo-text.js";
import { caliberName } from "../builds/calibers.js";
import { ItemPicture } from "../lists/item-picture.js";
import { PANEL_LINK, Panel, ROW } from "./panel.js";
import { commonRounds, killText } from "./rounds-best.js";

/** As many calibers as show. */
const MOST = 12;

/** The best round to buy for each of the calibers the most guns fire. */
export function HomeRounds({ data, gate }: { data: AmmoData; gate: PriceGate }) {
  const rows = useMemo(() => commonRounds(data, gate, MOST), [data, gate]);
  return (
    <Panel
      title={gate === null ? "Best rounds traders sell" : "Best rounds you can buy now"}
      aside={
        <Link to="/ammo" className={PANEL_LINK}>
          All rounds
        </Link>
      }
      note={
        rows.length === 0
          ? undefined
          : "For the calibers most guns fire. Fewest hits to kill someone in class 4 armor first."
      }
    >
      {rows.length === 0 ? (
        <p>No trader sells you a round yet.</p>
      ) : (
        <ul className="grid grid-cols-[repeat(auto-fill,minmax(min(250px,100%),1fr))] gap-x-6">
          {rows.map((row) => (
            <li key={row.round.id}>
              <Link to="/ammo" search={{ caliber: row.round.caliber }} className={ROW}>
                <ItemPicture item={row.round.id} />
                <span className="min-w-0 flex-1 [overflow-wrap:anywhere]">
                  <span className="block text-sm font-semibold leading-[1.3]">
                    {caliberName(row.round.caliber)} {row.round.shortName}
                  </span>{" "}
                  <span className="block text-13 leading-[1.35] text-[var(--color-muted-foreground)]">
                    {killText(row)}
                  </span>
                </span>{" "}
                <span className="shrink-0 font-mono text-sm font-medium">
                  {costText(row.access).replace(/ each$/, "")}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </Panel>
  );
}
