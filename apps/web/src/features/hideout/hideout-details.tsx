import type { CountActs } from "./count-line.js";
import type { Chosen } from "./choice.js";
import { CraftPanel } from "./craft-panel.js";
import { ItemPanel } from "./item-panel.js";
import type { Upgrade } from "./book.js";
import type { HideoutBoardState } from "./use-hideout-board.js";
import { UpgradePanel } from "./upgrade-panel.js";

/** What the player can do from the details, and where the page goes then. */
export interface DetailActs extends CountActs {
  readonly onLevel: (upgrade: Upgrade, level: number, pressed: Element) => void;
  readonly onBuild: (upgrade: Upgrade, pressed: Element) => void;
  readonly onAim: (upgrade: Upgrade, isStart: boolean) => void;
  readonly onGo: (ids: readonly string[]) => void;
}

/** The details of what is open: an upgrade, a craft or an item. */
export function HideoutDetails({
  board,
  shown,
  inline,
  onLevel,
  onBuild,
  onAim,
  onGo,
  ...counting
}: DetailActs & { board: HideoutBoardState; shown: Chosen; inline: boolean }) {
  const { view, scope, upgrades } = board;
  const { kind, key } = shown;
  const open = (upgrade: Upgrade) => onGo(board.openUpgrade(upgrade));
  if (kind === "craft") {
    const craft = view.book.data.crafts.find(({ id }) => id === key);
    return craft ? <CraftPanel view={view} craft={craft} inline={inline} /> : null;
  }
  if (kind === "item") {
    return (
      <ItemPanel
        view={view}
        item={key}
        chosen={shown.need === null ? null : upgrades}
        inline={inline}
        onOpen={open}
        onCraft={(craft) => onGo(board.openCraft(craft))}
        {...counting}
      />
    );
  }
  const upgrade = view.book.upgrades.get(key);
  return upgrade ? (
    <UpgradePanel
      view={view}
      upgrade={upgrade}
      scope={scope}
      inline={inline}
      onLevel={(level, pressed) => onLevel(upgrade, level, pressed)}
      onBuild={(pressed) => onBuild(upgrade, pressed)}
      onAim={(isStart) => onAim(upgrade, isStart)}
      onOpen={open}
      {...counting}
    />
  ) : null;
}
