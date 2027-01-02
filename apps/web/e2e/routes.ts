/**
 * Every routed page we ship today, with text the loaded page must show. Keep in sync with the
 * `__root.tsx` nav. `smoke.spec.ts` loads each at desktop width and `phone.spec.ts` at phone
 * width, so a route added here is covered at both.
 */
export const ROUTES: ReadonlyArray<{
  path: string;
  /** Text we expect on the loaded page. */
  contains: string;
}> = [
  { path: "/", contains: "What are you working on?" },
  { path: "/builds", contains: "Start a new one" },
  { path: "/ammo", contains: "Best you can buy now" },
  { path: "/quests", contains: "Add the quests you have in game" },
  { path: "/hideout", contains: "Set what you have built" },
  { path: "/maps", contains: "Only some are open each raid" },
  { path: "/profile", contains: "Your profile" },
  { path: "/builder/compare", contains: "A build someone shared" },
];
