import type { HideoutCraft } from "@tarkov/data";
import { cn } from "@tarkov/ui";
import { Section } from "../lists/details.js";
import { ItemPicture } from "../lists/item-picture.js";
import { craftDetails, type SumLine } from "./craft-details.js";
import { DetailLine, Hero } from "./detail-parts.js";
import type { HideoutView } from "./needs.js";

const TONE: Readonly<Record<SumLine["tone"], string>> = {
  plain: "",
  profit: "font-semibold text-[var(--color-better)]",
  loss: "font-semibold text-[var(--color-worse)]",
  quiet: "text-[var(--color-muted-foreground)]",
};

/** Everything about one craft: what goes in, and what it brings. */
export function CraftPanel({
  view,
  craft,
  inline,
}: {
  view: HideoutView;
  craft: HideoutCraft;
  inline: boolean;
}) {
  const details = craftDetails(view, craft);
  return (
    <>
      <Hero
        name={details.name}
        about={details.about}
        picture={<ItemPicture item={craft.makes.item} className="size-[52px]" />}
        inline={inline}
      />
      {details.locked !== "" && <p className="mt-3 text-[var(--color-worse)]">{details.locked}</p>}
      {details.wanted !== "" && (
        <p className="mt-3 text-[var(--color-foreground-2)]">{details.wanted}</p>
      )}
      <Section title="What goes in">
        <ul>
          {details.parts.map(({ item, name, note, cost }, i) => (
            <DetailLine
              key={i}
              end={
                <span className="font-mono text-13 text-[var(--color-muted-foreground)]">
                  {cost}
                </span>
              }
            >
              <ItemPicture item={item} className="size-8" />
              <span className="min-w-0 flex-1 leading-[1.3]">
                {name}{" "}
                <span className="block text-[12.5px] text-[var(--color-muted-foreground)]">
                  {note}
                </span>
              </span>
            </DetailLine>
          ))}
        </ul>
      </Section>
      <Section title="What you make">
        <ul>
          {details.sum.map(({ text, amount, tone }) => (
            <DetailLine
              key={text}
              end={<span className={cn("font-mono", TONE[tone])}>{amount}</span>}
            >
              <span className={cn("min-w-0 flex-1", TONE[tone])}>{text}</span>
            </DetailLine>
          ))}
        </ul>
      </Section>
      {details.few !== "" && (
        <p className="mt-2 text-13 text-[var(--color-worse)]">{details.few}</p>
      )}
    </>
  );
}
