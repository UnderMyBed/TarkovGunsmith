/**
 * The stations the site has a rule for, by slug. Each rule would quietly stop applying if upstream
 * renamed its station, so generation fails without any one of them.
 */
export const STATION = {
  /** Every player has it at level 1. */
  stash: "stash",
  /** Lowers the flea market's fee. */
  intelligenceCenter: "intelligence-center",
  /** There for the holidays only. */
  christmasTree: "christmas-tree",
  /** Its craft runs by itself. */
  bitcoinFarm: "bitcoin-farm",
  /** Costs the player something until its last level. */
  defectiveWall: "defective-wall",
} as const;
