import type { Page } from "@playwright/test";
import type { HideoutLog, PlayerProfile, QuestLog } from "@tarkov/data";

/** What a player can have added. Nothing of it is there on a first visit. */
export interface Player {
  readonly profile?: PlayerProfile;
  readonly quests?: QuestLog;
  readonly hideout?: HideoutLog;
  /** Builds as they are stored, oldest first, by weapon and parts. */
  readonly builds?: readonly { weaponId: string; attachments: Record<string, string> }[];
}

/** A block of the page. */
export const homeBlock = (page: Page, name: string) =>
  page.getByRole("main").getByRole("region", { name, exact: true });
export const homeTitle = (page: Page) => page.getByRole("heading", { level: 1 });

/** As the site stores one: see `features/builds/saved-builds.ts`. */
const storedBuild = (
  { weaponId, attachments }: { weaponId: string; attachments: Record<string, string> },
  order: number,
) => ({
  saved: 1,
  updatedAt: order + 1,
  build: {
    version: 6,
    weaponId,
    attachments,
    orphaned: [],
    createdAt: "2026-01-01T00:00:00.000Z",
  },
  locked: [],
  aside: [],
  bought: null,
});

/** Open Home as this player. */
export async function openHome(
  page: Page,
  player: Player,
  /** "load" for a test that holds a file back. */
  waitUntil: "networkidle" | "load" = "networkidle",
): Promise<void> {
  const { profile, quests, hideout, builds = [] } = player;
  await page.addInitScript(
    (entries) => {
      // Once: a reload keeps what the page itself has saved since.
      if (window.sessionStorage.getItem("seeded") !== null) return;
      window.sessionStorage.setItem("seeded", "yes");
      for (const [key, value] of entries) window.localStorage.setItem(key, value);
    },
    [
      ...(profile === undefined ? [] : [["tg:player-profile", profile] as const]),
      ...(quests === undefined ? [] : [["tg:quest-log", quests] as const]),
      ...(hideout === undefined ? [] : [["tg:hideout", hideout] as const]),
      ...builds.map((build, i) => [`tg:build:home-${i}`, storedBuild(build, i)] as const),
    ].map(([key, value]) => [key, JSON.stringify(value)] as [string, string]),
  );
  await page.goto("/", { waitUntil });
}
