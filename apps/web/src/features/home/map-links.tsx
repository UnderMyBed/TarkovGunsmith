import { Link } from "@tanstack/react-router";
import type { SiteData } from "@tarkov/data";
import { buttonVariants, cn } from "@tarkov/ui";
import { Panel } from "./panel.js";

/** Every map, each a link to it. */
export function HomeMaps({ maps }: { maps: SiteData["maps"] }) {
  return (
    <Panel title="Open a map">
      <ul className="mt-2 grid grid-cols-7 gap-2 max-[53.75rem]:grid-cols-4 max-[37.5rem]:grid-cols-2">
        {maps.map(({ slug, shortName }) => (
          <li key={slug} className="min-w-0">
            <Link
              to="/maps"
              search={{ map: slug }}
              className={cn(
                buttonVariants({ variant: "secondary" }),
                "flex h-full min-h-11 w-full justify-start whitespace-normal px-3 py-1 font-semibold leading-tight [overflow-wrap:anywhere]",
              )}
            >
              {shortName}
            </Link>
          </li>
        ))}
      </ul>
    </Panel>
  );
}
