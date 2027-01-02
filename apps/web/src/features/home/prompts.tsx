import { Link, type LinkProps } from "@tanstack/react-router";
import { Card, buttonVariants, cn, focusRing } from "@tarkov/ui";

/** Something the player hasn't set or added. */
export type Prompt = "import" | "level" | "quests" | "hideout" | "builds";

interface Ask {
  readonly title: string;
  readonly text: string;
  readonly button: string;
  readonly link: Pick<LinkProps, "to" | "hash">;
}

const ASKS: Readonly<Record<Prompt, Ask>> = {
  import: {
    title: "Import from TarkovTracker",
    text: "Brings your quests, hideout and level. Needs a token from their site.",
    button: "Import",
    link: { to: "/profile", hash: "tarkovtracker" },
  },
  level: {
    title: "Set your level",
    text: "Every page then shows what you can buy.",
    button: "Set",
    link: { to: "/profile" },
  },
  quests: {
    title: "Add your quests",
    text: "Pick the ones open in your game. We mark the earlier ones we can be sure of.",
    button: "Add",
    link: { to: "/quests" },
  },
  hideout: {
    title: "Set your hideout",
    text: "Pick the level of each station.",
    button: "Set",
    link: { to: "/hideout" },
  },
  builds: {
    title: "Build a gun",
    text: "See what it costs and which parts you can buy.",
    button: "Start",
    link: { to: "/builds" },
  },
};
const ORDER = Object.keys(ASKS) as Prompt[];

/** What the player can still set or add, each a link to where. */
export function HomePrompts({ wants }: { wants: readonly Prompt[] }) {
  const asks = ORDER.filter((prompt) => wants.includes(prompt));
  if (asks.length === 0) return null;
  return (
    <Card role="region" aria-label="Set up" className="px-4 py-1.5">
      <ul className="grid grid-cols-2 gap-x-6 max-[37.5rem]:grid-cols-1">
        {asks.map((prompt) => {
          const { title, text, button, link } = ASKS[prompt];
          return (
            // An odd one out is as wide as the panel.
            <li key={prompt} className="last:odd:col-span-full">
              <Link
                {...link}
                className={cn(
                  "-mx-2 grid h-full grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 rounded-[var(--radius)] px-2 py-[11px] hover:bg-[var(--color-divider)]",
                  focusRing,
                )}
              >
                <span>
                  <span className="block text-base font-semibold">{title}</span>{" "}
                  <span className="block text-13 text-[var(--color-foreground-2)]">
                    {prompt === "hideout" && !wants.includes("quests")
                      ? "See what to build next and which items to keep for it."
                      : text}
                  </span>
                </span>
                <span
                  aria-hidden
                  className={cn(
                    buttonVariants({ variant: prompt === "import" ? "default" : "secondary" }),
                    "h-11 font-semibold",
                  )}
                >
                  {button}
                </span>
              </Link>
            </li>
          );
        })}
      </ul>
    </Card>
  );
}
