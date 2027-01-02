// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { afterEach, beforeAll, describe, expect, it } from "vitest";
import { cleanup, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { QuestData } from "@tarkov/data";
import { capturedQuestData } from "../../test/captured-data.js";
import { DESIGN_QUEST_LOG } from "../../test/quest-player.js";
import { renderPage } from "../../test/render-page.js";
import { DATA, DESIGN_GATE, DESIGN_LOG } from "../hideout/testing.js";
import { questBook } from "../quests/book.js";
import { progressOf } from "../quests/testing.js";
import { questView } from "../quests/view.js";
import { homeHideout } from "./hideout-view.js";
import { HomeKeep } from "./keep-panel.js";
import { keepRows, type KeepRow } from "./keep.js";

let quests: QuestData;
beforeAll(async () => {
  quests = await capturedQuestData();
});
afterEach(cleanup);

const designRows = () => {
  const progress = progressOf({ ...DESIGN_QUEST_LOG, done: [] });
  return keepRows(
    questView({ book: questBook(quests), progress, gate: DESIGN_GATE }),
    homeHideout(DATA, DESIGN_LOG, DESIGN_GATE, quests, progress),
  );
};

const show = async (rows: readonly KeepRow[]) => {
  await renderPage(<HomeKeep rows={rows} />);
  return within(screen.getByRole("region", { name: "Keep these if you find them" }));
};

/** The items that show, and those that show on a phone. */
const shown = () => {
  const items = screen.getAllByRole("listitem", { hidden: true });
  const wide = items.filter(({ classList }) => !classList.contains("hidden"));
  return [wide.length, wide.filter(({ classList }) => !classList.contains("max-sm:hidden")).length];
};

describe("the keep list", () => {
  it("links each item to what needs it", async () => {
    const panel = await show(designRows());
    expect(panel.getByRole("link", { name: /^Graphics card/ })).toHaveAttribute(
      "href",
      "/quests?quest=semiconductor-crisis",
    );
    const capacitors = panel.getByRole("link", { name: /^Capacitors/ });
    expect(new URL((capacitors as HTMLAnchorElement).href).searchParams.get("upgrade")).toBe(
      "illumination 3",
    );
    expect(capacitors).toHaveTextContent("Illumination 3. You can craft it ×5");
  });

  it("shows 12, 6 on a phone, and all when asked, with focus where it was", async () => {
    const panel = await show(designRows());
    expect(shown()).toEqual([12, 6]);
    const button = panel.getByRole("button", { name: "Show all 23" });
    expect(button).toHaveAttribute("aria-expanded", "false");
    await userEvent.click(button);
    expect(shown()).toEqual([23, 23]);
    expect(button).toHaveTextContent("Show fewer");
    expect(button).toHaveAttribute("aria-expanded", "true");
    expect(button).toHaveFocus();
    await userEvent.click(button);
    expect(shown()).toEqual([12, 6]);
  });

  it("offers the rest only where some are left out", async () => {
    const panel = await show(designRows().slice(0, 9));
    expect(panel.getByRole("button", { name: "Show all 9" })).toHaveClass("sm:hidden");
    cleanup();
    expect((await show(designRows().slice(0, 6))).queryByRole("button")).toBeNull();
  });

  it("says so when nothing has to be found", async () => {
    const panel = await show([]);
    expect(panel.getByText("Nothing you need has to be found in raid right now.")).toBeVisible();
    expect(panel.queryByRole("list")).toBeNull();
  });
});
