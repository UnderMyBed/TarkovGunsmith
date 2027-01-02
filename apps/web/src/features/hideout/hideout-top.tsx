import type { RefObject } from "react";
import { Input } from "@tarkov/ui";
import { PageTitle } from "../nav/page-title.js";
import { Segments, type Segment } from "./segments.js";
import type { HideoutPart } from "./use-hideout-board.js";

const PARTS: readonly Segment<HideoutPart>[] = [
  { value: "upgrades", label: "Upgrades" },
  { value: "crafts", label: "Crafts" },
  { value: "levels", label: "Your levels" },
];

/** The heading, the page's three parts, and the search. */
export function HideoutTop({
  title,
  part,
  query,
  onPart,
  onQuery,
}: {
  title: RefObject<HTMLHeadingElement | null>;
  part: HideoutPart;
  query: string;
  onPart: (part: HideoutPart) => void;
  onQuery: (text: string) => void;
}) {
  const search = part === "crafts" ? "Search crafts" : "Search hideout";
  return (
    <div className="flex items-center gap-x-5 gap-y-3 max-[43.8125rem]:flex-wrap">
      <PageTitle ref={title}>Hideout</PageTitle>
      <Segments
        label="Show"
        segments={PARTS}
        value={part}
        className="max-[43.8125rem]:order-3 max-[43.8125rem]:w-full"
        onPick={onPart}
      />
      {/* At 16 px on phones: an iPhone zooms in on a smaller box. */}
      <Input
        type="search"
        aria-label={search}
        placeholder={search}
        value={query}
        onChange={(e) => onQuery(e.target.value)}
        className="ml-auto h-11 w-[300px] max-[43.8125rem]:w-[190px] max-[21.625rem]:w-full max-[43.8125rem]:text-base"
      />
    </div>
  );
}
