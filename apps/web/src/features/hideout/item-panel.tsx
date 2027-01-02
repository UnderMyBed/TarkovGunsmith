import { Link } from "@tanstack/react-router";
import type { HideoutCraft } from "@tarkov/data";
import { cn, focusRing } from "@tarkov/ui";
import { DETAIL_LINK, Section, TextButton } from "../lists/details.js";
import { ItemPicture } from "../lists/item-picture.js";
import { upgradeName, type Upgrade } from "./book.js";
import { CountLine, type CountActs } from "./count-line.js";
import { DetailLine, Hero, QUIET } from "./detail-parts.js";
import { itemDetails } from "./item-details.js";
import type { HideoutView } from "./needs.js";

/** Everything about one item: how many the player has, what needs it, and how to get it. */
export function ItemPanel({
  view,
  item,
  chosen,
  inline,
  onOpen,
  onCraft,
  ...acts
}: CountActs & {
  view: HideoutView;
  item: string;
  /** The upgrades its tile is for, or `null` for everything left. */
  chosen: readonly Upgrade[] | null;
  inline: boolean;
  onOpen: (upgrade: Upgrade) => void;
  onCraft: (craft: HideoutCraft) => void;
}) {
  const details = itemDetails(view, item, chosen);
  const { lines, upgrades, quests, crafts } = details;
  return (
    <>
      <Hero
        name={details.name}
        about={details.about}
        picture={<ItemPicture item={item} className="size-[52px]" />}
        inline={inline}
      />
      {lines.length > 0 && (
        <ul aria-label="How many you have" className="mt-2.5">
          {lines.map((line) => (
            <CountLine key={line.key} view={view} line={line} {...acts} />
          ))}
        </ul>
      )}
      {details.more !== "" && (
        <p className="text-13 text-[var(--color-muted-foreground)]">{details.more}</p>
      )}
      {upgrades.length > 0 && (
        <Section title="What needs it">
          <ul>
            {upgrades.map(({ upgrade, text }) => (
              <DetailLine
                key={`${upgrade.key} ${text}`}
                end={<span className={QUIET}>{text}</span>}
              >
                <TextButton className="min-h-9 flex-1" onPress={() => onOpen(upgrade)}>
                  {upgradeName(upgrade)}
                </TextButton>
              </DetailLine>
            ))}
          </ul>
        </Section>
      )}
      {quests.length > 0 && (
        <Section title={upgrades.length > 0 ? "Your quests need it too" : "Your quests need it"}>
          <ul>
            {quests.map(({ slug, name, count }) => (
              <DetailLine key={slug} end={<span className={QUIET}>×{count} found in raid</span>}>
                <Link
                  to="/quests"
                  className={cn(
                    "flex min-h-9 min-w-0 flex-1 items-center rounded-[var(--radius)] text-[var(--color-primary-text)] hover:underline max-[62.5rem]:min-h-11",
                    focusRing,
                  )}
                >
                  {name}
                </Link>
              </DetailLine>
            ))}
          </ul>
        </Section>
      )}
      {crafts.length > 0 && (
        <Section title="Crafts that make it">
          <ul>
            {crafts.map(({ craft, name, text }) => (
              <DetailLine key={craft.id} end={<span className={QUIET}>{text}</span>}>
                <TextButton className="min-h-9 flex-1" onPress={() => onCraft(craft)}>
                  {name}
                </TextButton>
              </DetailLine>
            ))}
          </ul>
        </Section>
      )}
      {details.wiki !== "" && (
        <p className="mt-1.5">
          <a href={details.wiki} target="_blank" rel="noreferrer" className={DETAIL_LINK}>
            Where to find it, on the wiki
          </a>
        </p>
      )}
    </>
  );
}
