// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { staticBuilderDataSource, type BuilderDataSource } from "@tarkov/data";
import type { OptimizationResult } from "@tarkov/optimizer";
import { cardWith, fittedParts, isLocked, statOf } from "../../../test/build-page.js";
import { capturedBuilderData } from "../../../test/captured-data.js";
import { LL2_PROFILE, M4A1, M4A1_24 } from "../../../test/m4a1-24.js";
import { renderRoute } from "../../../test/render-route.js";
import { saveTestBuild, setTestProfile } from "../../../test/saved-build.js";
import type { AutoBuildReply, AutoBuildRequest } from "./auto-build-protocol.js";

/* Auto build on the 24-part M4A1, through the real `/builds/:id` route and the real solver. jsdom has
 * no workers, so the solver runs here, a tick after it is asked. */

interface Asked {
  requests: AutoBuildRequest[];
  breaks: boolean;
  /** What the first goal is answered with, in place of solving. */
  failure: OptimizationResult | null;
}
const asked = vi.hoisted((): Asked => ({ requests: [], breaks: false, failure: null }));
vi.mock("./auto-build-worker.js", async () => {
  const { answerAutoBuild } = await import("./auto-build-protocol.js");
  return {
    startAutoBuildWorker: () => {
      let stopped = false;
      const worker = {
        onmessage: null as ((event: { data: AutoBuildReply }) => void) | null,
        terminate: () => (stopped = true),
        postMessage: (request: AutoBuildRequest) => {
          asked.requests.push(request);
          setTimeout(() => {
            if (stopped) return;
            const post = (data: AutoBuildReply) => worker.onmessage?.({ data });
            if (asked.breaks) post({ type: "error", message: "It broke." });
            else if (asked.failure !== null) {
              const goal = { type: "blend", recoilWeight: 0.5 } as const;
              post({ type: "answer", goal, result: asked.failure });
              post({ type: "done" });
            } else answerAutoBuild(request, post);
          });
        },
      };
      return worker;
    },
  };
});

let builderData: BuilderDataSource;
let pricesFail = false;
beforeAll(async () => {
  const { snapshot, prices } = await capturedBuilderData();
  builderData = staticBuilderDataSource(snapshot, prices);
});

beforeEach(() => {
  asked.requests = [];
  asked.breaks = false;
  asked.failure = null;
  pricesFail = false;
  setTestProfile(LL2_PROFILE);
  saveTestBuild({ weaponId: M4A1, attachments: M4A1_24 });
});
afterEach(() => {
  cleanup();
  localStorage.clear();
  sessionStorage.clear();
});

const PM = "5448bd6b4bdc2dfc2f8b4569";
/** A pistol with iron sights and a magazine of 8. */
const PM_PARTS = {
  mod_magazine: "5448c12b4bdc2d02308b456f",
  mod_reciever: "6374a822e629013b9c0645c8",
  "mod_reciever/mod_sight_rear": "63c6adcfb4ba094317063742",
  mod_pistolgrip: "6374a7e7417239a7bf00f042",
};

async function open(...locks: string[]) {
  return openWith(24, locks);
}

async function openWith(count: number, locks: readonly string[] = []) {
  const source = pricesFail
    ? { ...builderData, prices: () => Promise.reject(new Error("no prices")) }
    : builderData;
  const view = await renderRoute("/builds/mine", { builderData: source });
  await waitFor(() => expect(fittedParts()).toHaveLength(count));
  const user = userEvent.setup();
  for (const name of locks) {
    await user.click(cardWith(name));
    await user.click(screen.getByRole("button", { name: `Lock ${name}` }));
  }
  await user.click(screen.getByRole("tab", { name: "Auto build" }));
  return { user, ...view };
}

const panel = () => within(screen.getByRole("region", { name: "Auto build" }));
const picks = () => panel().findByRole("list", { name: "Builds to pick from" });
const pick = async (name: RegExp | ((name: string) => boolean)) =>
  within(await picks()).findByRole("button", { name });

describe("Auto build", () => {
  it("keeps the locked parts, says what it leaves out, and undo takes it back", async () => {
    const { user } = await open("PMAG D60", "BRAVO4");
    expect(
      panel().getByText(/^It keeps your 2 locked parts and works on the other 22\./),
    ).toBeInTheDocument();
    const card = await pick(/^Highest ergonomics/);
    await user.click(card);
    expect(card).toHaveAttribute("aria-expanded", "true");
    expect(panel().getByText(/^It keeps the PMAG D60, which you can't buy\./)).toBeInTheDocument();
    const promised = /([\d.]+) ergo/.exec(card.textContent ?? "")![1]!;

    await user.click(panel().getByRole("button", { name: "Use this build" }));
    expect(statOf("Ergonomics")).toHaveTextContent(promised);
    for (const name of ["PMAG D60", "BRAVO4"]) expect(isLocked(cardWith(name))).toBe(true);
    expect(screen.getByRole("region", { name: "Auto build" })).toHaveFocus();
    expect(await pick(/^Highest ergonomics/)).toHaveTextContent("This is your build.");
    // The build changed but nothing it keeps to did, so nothing is worked out again.
    expect(asked.requests).toHaveLength(1);

    await user.click(screen.getByRole("button", { name: "Undo" }));
    expect(statOf("Ergonomics")).toHaveTextContent("69.2");
    expect(fittedParts()).toHaveLength(24);
  });

  it("previews any build on the chart, by keyboard too", async () => {
    const { user } = await open("PMAG D60");
    await picks();
    const chart = within(panel().getByRole("group", { name: /^Best builds/ }));
    const points = chart.getAllByRole("button");
    expect(points.length).toBeGreaterThan(3);
    points[1]!.focus();
    await user.keyboard("{Enter}");
    expect(points[1]).toHaveAttribute("aria-pressed", "true");
    const figures = points[1]!.getAttribute("aria-label")!;
    const card = await pick((name) => name.includes(figures));
    expect(card).toHaveAttribute("aria-expanded", "true");
    expect(panel().getByRole("list", { name: "What changes" })).toBeInTheDocument();
  });

  it("offers to lock what the builds leave off, in one step", async () => {
    saveTestBuild({ weaponId: PM, attachments: PM_PARTS });
    asked.failure = {
      ok: false,
      reason: "needs-conflict",
      needs: [1],
      alone: true,
      locksToo: false,
      message: "",
    };
    const { user } = await openWith(4);
    const alert = within(await panel().findByRole("alert"));
    asked.failure = null;
    await user.click(alert.getByRole("button", { name: "Don't ask for a magazine" }));
    expect(await panel().findByText(/^Some of these leave your magazine off/)).toBeInTheDocument();
    await user.click(panel().getByRole("button", { name: "Lock it" }));
    await waitFor(() => expect(asked.requests).toHaveLength(3));
    expect(screen.getByRole("region", { name: "Auto build" })).toHaveFocus();
    expect(asked.requests[2]!.input.constraints.lockedSlots).toEqual(
      new Map([["mod_magazine", PM_PARTS.mod_magazine]]),
    );
    await picks();
    expect(panel().queryByText(/^Some of these leave/)).not.toBeInTheDocument();
  });

  it("leaves no gun without the magazine and sight it came with", async () => {
    saveTestBuild({ weaponId: PM, attachments: PM_PARTS });
    await openWith(4);
    await picks();
    expect(panel().queryByText(/^Some of these leave/)).not.toBeInTheDocument();
  });

  it("asks for what the build has, and drops what no build can have", async () => {
    asked.failure = {
      ok: false,
      reason: "needs-conflict",
      needs: [0],
      alone: true,
      locksToo: false,
      message: "No complete build has everything you asked for.",
    };
    const { user } = await open();
    const alert = within(await panel().findByRole("alert"));
    expect(asked.requests[0]!.input.constraints.needs).toHaveLength(5);
    asked.failure = null;
    await user.click(alert.getByRole("button", { name: "Don't ask for a suppressor" }));
    await picks();
    expect(asked.requests[1]!.input.constraints.needs).toHaveLength(4);
  });

  it("says which limit to loosen when nothing fits, and loosens it", async () => {
    const { user } = await open("PMAG D60");
    await picks();
    await user.click(panel().getByRole("checkbox", { name: "Budget limit" }));
    await user.type(panel().getByRole("textbox", { name: /^Most to spend/ }), "1000");
    const alert = await panel().findByRole("alert");
    expect(panel().getByRole("status")).toHaveTextContent("No build fits these limits");
    expect(alert).toHaveTextContent(/costs ₽[\d,]+, over the ₽1,000 budget\./);
    await user.click(within(alert).getByRole("button", { name: "Turn off the budget limit" }));
    await picks();
    expect(panel().getByRole("checkbox", { name: "Budget limit" })).not.toBeChecked();
    expect(panel().queryByRole("alert")).not.toBeInTheDocument();
  });

  it("goes past what the player can buy when asked to, and says which parts", async () => {
    const { user } = await open();
    await picks();
    await user.click(panel().getByRole("checkbox", { name: "Only parts I can buy" }));
    await user.click(await pick(/^Highest ergonomics/));
    expect(
      panel().getByText("You can't buy the Ravage yet. The price leaves it out."),
    ).toBeInTheDocument();
  });

  it("prices a build as the strip will once it is yours, and says what your price leaves out", async () => {
    const { user } = await open();
    await picks();
    const before = /₽[\d,]+/.exec(statOf("Price").textContent)![0];
    // Past the player's reach, where the cheapest offer of all is not one they can take.
    await user.click(panel().getByRole("checkbox", { name: "Only parts I can buy" }));
    await user.click(await pick(/^Lowest recoil/));
    expect(
      panel().getByText("Your build's price leaves out the PMAG D60, which you can't buy."),
    ).toBeInTheDocument();
    const figures = panel().getAllByText("Price", { selector: "dt" }).at(-1)!.nextElementSibling;
    const [yours, theirs] = figures!.textContent.match(/₽[\d,]+/g)!;
    expect(yours).toBe(before);
    await user.click(panel().getByRole("button", { name: "Use this build" }));
    expect(statOf("Price")).toHaveTextContent(theirs!);
  });

  it("says nothing of what can be bought when prices fail to load", async () => {
    pricesFail = true;
    const { user } = await open("X400U");
    await user.click(await pick(/^Lowest recoil/));
    expect(panel().getByRole("button", { name: "Use this build" })).toBeInTheDocument();
    expect(panel().queryByText(/can't buy|leaves/)).not.toBeInTheDocument();
  });

  it("offers parts out of reach when that is what keeps every lock from fitting", async () => {
    asked.failure = {
      ok: false,
      reason: "lock-conflict",
      paths: ["mod_magazine"],
      alone: true,
      message: "",
    };
    const { user } = await open("PMAG D60");
    const alert = within(await panel().findByRole("alert"));
    expect(
      alert.getByText("No complete build you can buy keeps every part you locked."),
    ).toBeInTheDocument();
    expect(alert.getByRole("button", { name: "Unlock PMAG D60" })).toBeInTheDocument();
    asked.failure = null;
    await user.click(alert.getByRole("button", { name: "Include parts I can't buy" }));
    await picks();
    expect(isLocked(cardWith("PMAG D60"))).toBe(true);
  });

  it("says when what is typed as a budget limits nothing", async () => {
    const { user } = await open("PMAG D60");
    await picks();
    await user.click(panel().getByRole("checkbox", { name: "Budget limit" }));
    const amount = panel().getByRole("textbox", { name: /^Most to spend/ });
    expect(amount).toHaveAccessibleDescription(/Nothing is limited yet/);
    expect(amount).not.toBeInvalid();
    await user.type(amount, "lots");
    expect(amount).toBeInvalid();
    await user.clear(amount);
    await user.type(amount, "900k");
    expect(amount).not.toHaveAccessibleDescription();
  });

  it("keeps its headline a heading", async () => {
    await open();
    await picks();
    expect(panel().getByRole("heading", { level: 2 })).toHaveTextContent(/./);
  });

  it("hands the build and yours to Compare", async () => {
    const { user, router } = await open("PMAG D60");
    await user.click(await pick(/^Highest ergonomics/));
    await user.click(panel().getByRole("button", { name: "Compare" }));
    await waitFor(() => expect(router.state.location.pathname).toBe("/builder/compare"));
    expect(
      await screen.findByRole("heading", { name: /^Auto build, highest ergonomics/ }),
    ).toBeInTheDocument();
  });

  it("offers another try when the solver breaks", async () => {
    asked.breaks = true;
    const { user } = await open();
    expect(await panel().findByRole("alert")).toHaveTextContent("It broke.");
    asked.breaks = false;
    await user.click(panel().getByRole("button", { name: "Try again" }));
    await picks();
  });

  it("moves between tabs by arrow key, and a card goes back to swapping", async () => {
    const { user } = await open();
    await user.keyboard("{ArrowLeft}");
    expect(screen.getByRole("tab", { name: "Swap part" })).toHaveFocus();
    expect(screen.getByRole("tab", { name: "Swap part" })).toHaveAttribute("aria-selected", "true");
    await user.keyboard("{ArrowRight}");
    expect(screen.getByRole("region", { name: "Auto build" })).toBeInTheDocument();
  });
});
