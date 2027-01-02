import { Button, cn } from "@tarkov/ui";
import { Section, TextButton } from "../lists/details.js";
import { ItemPicture } from "../lists/item-picture.js";
import { onSinglePress } from "../lists/single-press.js";
import { upgradeName, type Upgrade } from "./book.js";
import { CountLine, type CountActs } from "./count-line.js";
import { DetailLine, Hero, QUIET } from "./detail-parts.js";
import { LevelPicker } from "./level-picker.js";
import type { HideoutView } from "./needs.js";
import { levelOf } from "./player.js";
import { isRoubles } from "./prices.js";
import { StationPicture } from "./station-picture.js";
import { NEED_TEXT, upgradeDetails } from "./upgrade-details.js";
import type { Scope } from "./upgrades.js";

/** Everything about one level of a station, and what the player can do with it. */
export function UpgradePanel({
  view,
  upgrade,
  scope,
  inline,
  onLevel,
  onBuild,
  onAim,
  onOpen,
  ...acts
}: CountActs & {
  view: HideoutView;
  upgrade: Upgrade;
  scope: Scope;
  inline: boolean;
  onLevel: (level: number, pressed: Element) => void;
  onBuild: (pressed: Element) => void;
  /** Aims for this upgrade, or stops. */
  onAim: (isStart: boolean) => void;
  onOpen: (upgrade: Upgrade) => void;
}) {
  const { station, level } = upgrade;
  const details = upgradeDetails(view, upgrade, scope);
  const { state, aim, items, cash } = details;
  return (
    <>
      <Hero
        name={station.name}
        about={details.about}
        picture={<StationPicture picture={station.picture} className="size-[52px]" />}
        inline={inline}
      />
      <div className="mt-3.5 flex items-center gap-2.5 text-13 text-[var(--color-muted-foreground)] max-[43.8125rem]:flex-col max-[43.8125rem]:items-stretch">
        Your level
        <LevelPicker station={station} level={levelOf(view, station.slug)} onPick={onLevel} />
      </div>
      {state !== "done" && (
        <>
          <div className={cn("flex gap-2", inline ? "mt-2.5" : "mt-3.5")}>
            <Button
              variant={state === "ready" ? "default" : "secondary"}
              className="h-11 flex-1 px-2 text-15 font-semibold"
              onClick={onSinglePress(onBuild)}
            >
              Mark level {level} built
            </Button>
            {aim !== null && (
              <Button
                variant="secondary"
                className="h-11 flex-1 px-2 text-15 font-semibold"
                onClick={() => onAim(aim === "start")}
              >
                {aim === "start" ? "Show the way there" : "Stop aiming for it"}
              </Button>
            )}
          </div>
          <Section title={`To build level ${level}`}>
            {details.needs.length > 0 && (
              <ul aria-label={`What level ${level} needs first`}>
                {details.needs.map((need) => (
                  <DetailLine
                    key={need.text}
                    end={
                      <span
                        className={cn(
                          QUIET,
                          need.state === "missing" && "text-[var(--color-worse)]",
                        )}
                      >
                        {NEED_TEXT[need.state]}
                      </span>
                    }
                  >
                    {need.upgrade === null ? (
                      <span className="min-w-0 flex-1">{need.text}</span>
                    ) : (
                      <TextButton
                        className="min-h-9 flex-1"
                        onPress={() => need.upgrade && onOpen(need.upgrade)}
                      >
                        {need.text}
                      </TextButton>
                    )}
                  </DetailLine>
                ))}
              </ul>
            )}
            {items.length + cash.length === 0 ? (
              <p className="text-[var(--color-muted-foreground)]">No items.</p>
            ) : (
              <ul aria-label={`Items for level ${level}`}>
                {items.map((line) => (
                  <CountLine key={line.key} view={view} line={line} hasPicture {...acts} />
                ))}
                {cash.map(({ item, name, amount, note }) => (
                  <li
                    key={item}
                    className="flex min-h-12 items-center gap-2.5 border-t border-[var(--color-border)] py-1.5 leading-[1.35]"
                  >
                    <ItemPicture item={item} className="size-9" />
                    <span className="min-w-0 flex-1">
                      {name}
                      {/* Its line is there before the price is. */}
                      {!isRoubles(item) && (
                        <small className="block text-[12.5px] text-[var(--color-muted-foreground)]">
                          {note || "\u00a0"}
                        </small>
                      )}
                    </span>{" "}
                    <span className="font-mono">{amount}</span>
                  </li>
                ))}
              </ul>
            )}
            <p className="mt-1.5 text-13 text-[var(--color-muted-foreground)]">{details.time}</p>
          </Section>
        </>
      )}
      <Section title={details.givesTitle}>
        <ul className="text-[var(--color-foreground-2)]">
          {details.gives.map((text) => (
            <li key={text}>{text}</li>
          ))}
        </ul>
      </Section>
      {details.helps.length > 0 && (
        <Section title="What it helps unlock">
          <ul className="flex flex-wrap gap-x-3.5">
            {details.helps.map((other) => (
              <li key={other.key}>
                <TextButton onPress={() => onOpen(other)}>{upgradeName(other)}</TextButton>
              </li>
            ))}
          </ul>
        </Section>
      )}
    </>
  );
}
