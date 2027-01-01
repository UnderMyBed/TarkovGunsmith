// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { staticBuilderDataSource, type BuilderDataSource } from "@tarkov/data";
import type { OptimizationResult } from "@tarkov/optimizer";
import { cardFor, cardWith, fittedParts, isLocked, statOf } from "../../../test/build-page.js";
import { capturedBuilderData } from "../../../test/captured-data.js";
import { LL2_PROFILE, M4A1, M4A1_24 } from "../../../test/m4a1-24.js";
import { renderRoute } from "../../../test/render-route.js";
import { saveTestBuild, setTestProfile } from "../../../test/saved-build.js";
import { readSavedBuild, readSavedBuilds } from "../../builds/saved-builds.js";
import { ERGONOMICS_END, RECOIL_END, type AutoAnswer } from "./goals.js";
import { optionsThisVisit } from "./use-auto-options.js";
import type { AutoBuildReply, AutoBuildRequest } from "./auto-build-protocol.js";

/* The Auto build page, through the real `/builds/:id?view=auto` route and the real solver. jsdom has no
 * workers, so the solver runs here, a tick after it is asked. */

interface Asked {
  requests: AutoBuildRequest[];
  breaks: boolean;
  /** What the first goal is answered with, in place of solving. */
  failure: OptimizationResult | null;
  /** Given in place of solving. */
  answers: AutoAnswer[] | null;
  /** Gives every answer but never says it is done. */
  unfinished: boolean;
  /** Replies for the worker that was asked last. */
  send: (reply: AutoBuildReply) => void;
}
const asked = vi.hoisted((): Asked => ({
  requests: [],
  breaks: false,
  failure: null,
  answers: null,
  unfinished: false,
  send: () => {},
}));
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
            asked.send = (data) => worker.onmessage?.({ data });
            const post = (data: AutoBuildReply) => {
              if (!asked.unfinished || data.type !== "done") worker.onmessage?.({ data });
            };
            if (asked.breaks) post({ type: "error", message: "It broke." });
            else if (asked.failure !== null) {
              const goal = { type: "blend", recoilWeight: 0.5 } as const;
              post({ type: "answer", goal, result: asked.failure });
              post({ type: "done" });
            } else if (asked.answers !== null) {
              for (const answer of asked.answers) post({ type: "answer", ...answer });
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
  asked.answers = null;
  asked.unfinished = false;
  asked.send = () => {};
  pricesFail = false;
  setTestProfile(LL2_PROFILE);
  saveTestBuild({ weaponId: M4A1, attachments: M4A1_24, name: "Night M4" });
});
afterEach(() => {
  cleanup();
  optionsThisVisit.clear();
  vi.restoreAllMocks();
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
const LINK = "/builds/mine?view=auto";

const source = () =>
  pricesFail
    ? { ...builderData, prices: () => Promise.reject(new Error("no prices")) }
    : builderData;

/** Opens the build, locks those parts, and presses Auto build. */
async function open(...locks: string[]) {
  const view = await renderRoute("/builds/mine", { builderData: source() });
  await waitFor(() => expect(fittedParts().length).toBeGreaterThan(0));
  const user = userEvent.setup();
  for (const name of locks) {
    await user.click(cardWith(name));
    await user.click(screen.getByRole("button", { name: `Lock ${name}` }));
  }
  await user.click(autoButton());
  await screen.findByRole("heading", { level: 1, name: /^Auto build for / });
  return { user, ...view };
}

const autoButton = () => screen.getByRole("button", { name: "Auto build" });
const region = (name: string) => within(screen.getByRole("region", { name }));
const options = () => region("What you want");
const best = () => region("Best builds");
const result = () => region("The build you picked");
const back = () => screen.getByRole("button", { name: "Back to the build" });
const use = () => result().getByRole("button", { name: "Use this build" });
const picks = () => within(best().getByRole("group", { name: "Builds to start from" }));
/** Waits for the run to end, and gives the button of the build with that name. */
async function pick(name: string) {
  await screen.findByRole("heading", { level: 2, name: /best builds?,|best at both/ });
  return picks().getByRole("button", { name: new RegExp(`^${name}`) });
}
const points = () =>
  within(best().getByRole("group", { name: /^Every build found/ })).getAllByRole("button");
const figure = (label: string) =>
  within(result().getByRole("row", { name: new RegExp(`^${label}`) })).getAllByRole("cell");
const partList = () =>
  within(region("Parts in this build").getByRole("list")).getAllByRole("listitem");
const chips = () =>
  within(options().getByRole("list", { name: "Kept and left out" }))
    .getAllByRole("button")
    .map((b) => b.textContent);
const needs = (at: number) => asked.requests.at(at)!.input.constraints.needs;

/** An answer with these figures, and the parts of the M4A1 less `without`. */
const answer = (ergonomics: number, verticalRecoil: number, without = ""): AutoAnswer => ({
  goal: { type: "level", minErgonomics: ergonomics },
  result: {
    ok: true,
    build: {
      attachments: Object.fromEntries(Object.entries(M4A1_24).filter(([path]) => path !== without)),
    },
    stats: { ergonomics, verticalRecoil, horizontalRecoil: 200, accuracy: 2, weight: 4 },
  } as unknown as OptimizationResult,
});
const LATE: AutoAnswer = {
  goal: { type: "blend", recoilWeight: ERGONOMICS_END },
  result: { ok: false, reason: "timeout" },
};

const BROKE = /^Something went wrong while finding builds\. Your build hasn't changed\./;

const conflict = (over: object): OptimizationResult => ({
  ok: false,
  reason: "needs-conflict",
  needs: [0],
  alone: true,
  locksToo: false,
  message: "No complete build has everything you asked for.",
  ...over,
});

const lockConflict = (path: string): OptimizationResult => ({
  ok: false,
  reason: "lock-conflict",
  paths: [path],
  alone: true,
  message: "",
});

describe("the way in and out", () => {
  it("opens from the build, and Use brings the build back with one undo", async () => {
    const { user, router } = await open("PMAG D60", "BRAVO4");
    expect(router.state.location.search).toEqual({ view: "auto" });
    const heading = screen.getByRole("heading", { level: 1, name: "Auto build for Night M4" });
    expect(heading).toHaveFocus();
    await user.click(await pick("Highest ergonomics"));
    const promised = figure("Ergonomics")[1]!.textContent.replace(" (better)", "");
    const { locked, aside } = readSavedBuild("mine")!;

    await user.click(use());
    expect(await screen.findByRole("button", { name: "Auto build" })).toHaveFocus();
    expect(router.state.location.search).toEqual({});
    expect(
      screen.getByText("Your build is now the one you picked. Undo takes it back."),
    ).toBeInTheDocument();
    expect(statOf("Ergonomics")).toHaveTextContent(promised);
    for (const name of ["PMAG D60", "BRAVO4"]) expect(isLocked(cardWith(name))).toBe(true);

    await user.click(screen.getByRole("button", { name: "Undo" }));
    expect(readSavedBuild("mine")).toMatchObject({
      build: { attachments: M4A1_24 },
      locked,
      aside,
    });
    expect(screen.queryByText(/^Your build is now/)).not.toBeInTheDocument();
    expect(locked).toHaveLength(2);
  });

  it("stops saying the build was replaced once it is changed again", async () => {
    const { user } = await open();
    await user.click(await pick("Highest ergonomics"));
    await user.click(use());
    await screen.findByText(/^Your build is now/);
    await user.click(cardFor("Magazine:"));
    await user.click(screen.getByRole("button", { name: "Take off" }));
    expect(screen.queryByText(/^Your build is now/)).not.toBeInTheDocument();
    // Nor again when the build comes back to those parts.
    await user.click(screen.getByRole("button", { name: "Undo" }));
    expect(screen.queryByText(/^Your build is now/)).not.toBeInTheDocument();
  });

  it("stops saying Undo takes it back once a part is locked, which Undo would take back", async () => {
    const { user } = await open();
    await user.click(await pick("Highest ergonomics"));
    await user.click(use());
    await screen.findByText(/^Your build is now/);
    await user.click(cardFor("Magazine:"));
    await user.click(screen.getByRole("button", { name: /^Lock / }));
    expect(screen.queryByText(/^Your build is now/)).not.toBeInTheDocument();
  });

  it("keeps the options through Compare and back", async () => {
    const { user, router } = await open();
    await pick("Balanced");
    await user.click(options().getByRole("switch", { name: "Suppressor" }));
    await pick("Balanced");
    await user.click(result().getByRole("button", { name: "Compare with mine" }));
    await waitFor(() => expect(router.state.location.pathname).toBe("/builder/compare"));
    act(() => router.history.back());
    expect(await screen.findByRole("switch", { name: "Suppressor" })).not.toBeChecked();
  });

  it.each(["button", "browser"])(
    "Back by the %s leaves the build alone and keeps the options",
    async (how) => {
      const { user, router } = await open();
      const stored = localStorage.getItem("tg:build:mine");
      await pick("Balanced");
      await user.click(options().getByRole("switch", { name: "Suppressor" }));
      await user.type(options().getByRole("textbox", { name: "What you'll spend" }), "900k");
      if (how === "button") await user.click(back());
      else act(() => router.history.back());
      expect(await screen.findByRole("button", { name: "Auto build" })).toHaveFocus();
      expect(fittedParts()).toHaveLength(24);
      expect(localStorage.getItem("tg:build:mine")).toBe(stored);
      expect(screen.getByRole("button", { name: "Undo" })).toBeDisabled();

      await user.click(autoButton());
      expect(await screen.findByRole("switch", { name: "Suppressor" })).not.toBeChecked();
      expect(options().getByRole("textbox", { name: "What you'll spend" })).toHaveValue("900k");
    },
  );

  it("opens from its own link, and Back then shows the build", async () => {
    const { router } = await renderRoute(LINK, { builderData });
    const user = userEvent.setup();
    await pick("Balanced");
    await user.click(back());
    await screen.findByRole("region", { name: "All parts" });
    expect(router.state.location.href).toBe("/builds/mine");
  });

  it("says a build is missing, unreadable or without its gun as the build page does", async () => {
    await renderRoute("/builds/nothing?view=auto", { builderData });
    expect(screen.getByRole("heading", { name: /isn’t in this browser/ })).toBeInTheDocument();
    cleanup();
    localStorage.setItem("tg:build:mine", "{not json");
    await renderRoute(LINK, { builderData });
    expect(screen.getByRole("heading", { name: /can’t read this build/ })).toBeInTheDocument();
    cleanup();
    saveTestBuild({ weaponId: "gone", name: "Old faithful" });
    await renderRoute(LINK, { builderData });
    expect(await screen.findByText(/no longer in the game/)).toBeInTheDocument();
    expect(asked.requests).toHaveLength(0);
  });

  it("says when the game data fails to load", async () => {
    const snapshot = () => Promise.reject(new Error("down"));
    await renderRoute(LINK, { builderData: { ...builderData, snapshot } });
    expect(await screen.findByText("Game data couldn't be loaded")).toBeInTheDocument();
  });

  it("shows the build for any other view", async () => {
    await renderRoute("/builds/mine?view=other", { builderData });
    expect(await screen.findByRole("region", { name: "All parts" })).toBeInTheDocument();
  });
});

describe("what it found", () => {
  it("picks Balanced by itself, and measures it against yours", async () => {
    await open();
    expect(await pick("Balanced")).toHaveAttribute("aria-pressed", "true");
    expect(result().getByRole("heading", { name: "Balanced" })).toBeInTheDocument();
    const [yours, theirs] = figure("Ergonomics");
    expect(yours).toHaveTextContent(/^69.2$/);
    expect(theirs).toHaveTextContent(/ \((better|worse)\)$/);
    for (const label of ["Vert. recoil", "Horiz. recoil", "Accuracy, MOA", "Weight, kg", "Price"])
      expect(figure(label)).toHaveLength(2);
    expect(result().getByText(/^\d+ new parts\./)).toBeInTheDocument();
  });

  it("shows any build on the chart, by keyboard too, with every part it has", async () => {
    const { user } = await open("PMAG D60");
    await pick("Balanced");
    expect(points().length).toBeGreaterThan(3);
    points()[1]!.focus();
    await user.keyboard("{Enter}");
    expect(points()[1]).toHaveAttribute("aria-pressed", "true");
    const [, ergo] = /^([\d.]+) ergo/.exec(points()[1]!.getAttribute("aria-label")!)!;
    expect(figure("Ergonomics")[1]).toHaveTextContent(ergo!);
    const magazine = partList().find((li) => li.textContent.includes("PMAG D60"))!;
    expect(magazine).toHaveTextContent(/magazine.*Already on your build/);
    expect(within(magazine).getByText("Locked")).toBeInTheDocument();
    expect(partList().filter((li) => li.textContent.includes("Locked"))).toHaveLength(1);
  });

  it("waits for the last build before it picks one, and says so once", async () => {
    asked.unfinished = true;
    const { user } = await open();
    await waitFor(() => expect(points().length).toBeGreaterThan(3));
    const said = () =>
      screen.getAllByRole("status").filter((s) => s.textContent.startsWith("Working out"));
    expect(said()).toHaveLength(1);
    expect(screen.queryByRole("button", { name: "Use this build" })).not.toBeInTheDocument();
    expect(document.activeElement).toHaveTextContent("Auto build for Night M4");
    // A point can be looked at as soon as it is there.
    await user.click(points()[0]!);
    expect(use()).toBeEnabled();
  });

  it("promises no build, and no point to pick, before there are any", async () => {
    asked.answers = [];
    asked.unfinished = true;
    await open();
    await waitFor(() => expect(asked.requests).toHaveLength(1));
    expect(result().getByRole("heading")).not.toHaveTextContent("Balanced");
    expect(screen.queryByText(/Pick (a|any) point/)).not.toBeInTheDocument();
    await waitFor(() => asked.send({ type: "answer", ...answer(50, 60) }));
    expect(await result().findByText(/Pick a point/)).toBeInTheDocument();
  });

  it("keeps the picked build on show until the run ends, when a later one beats it", async () => {
    asked.answers = [answer(50, 60), answer(40, 50, "mod_magazine")];
    asked.unfinished = true;
    const { user } = await open();
    await waitFor(() => expect(points()).toHaveLength(2));
    points()[1]!.focus();
    await user.keyboard("{Enter}");
    expect(figure("Ergonomics")[1]).toHaveTextContent(/^50/);
    act(() => asked.send({ type: "answer", ...answer(60, 55, "mod_stock") }));
    expect(points()).toHaveLength(2);
    expect(figure("Ergonomics")[1]).toHaveTextContent(/^50/);
    act(() => asked.send({ type: "done" }));
    expect(figure("Ergonomics")[1]).toHaveTextContent(/^60/);
  });

  it("forgets the pick when the options change", async () => {
    const { user } = await open();
    await user.click(await pick("Lowest recoil"));
    await user.click(options().getByRole("switch", { name: "Only parts I can buy" }));
    await user.click(options().getByRole("switch", { name: "Only parts I can buy" }));
    expect(await pick("Balanced")).toHaveAttribute("aria-pressed", "true");
  });

  it("calls nothing the best when a search ran out of time", async () => {
    asked.answers = [answer(50, 60), LATE];
    await open();
    expect(await best().findByRole("heading", { name: "One build found" })).toBeInTheDocument();
    expect(best().queryByText(/No other build|Nothing beats/)).not.toBeInTheDocument();
    expect(
      best().getByText(/^One search ran out of time.* Keeping more parts makes it quicker\.$/),
    ).toBeInTheDocument();
    expect(result().getByRole("heading")).not.toHaveTextContent(/best/i);
  });

  it("offers no picks when every search ran out of time", async () => {
    asked.answers = [LATE];
    await open();
    await best().findByRole("heading", { name: "The search ran out of time" });
    expect(best().queryByText(/No other build|Nothing beats|Pick any/)).not.toBeInTheDocument();
    expect(best().queryByRole("group", { name: "Builds to start from" })).not.toBeInTheDocument();
  });

  it("picks the first build there is when none is balanced", async () => {
    const end = (recoilWeight: number, found: AutoAnswer): AutoAnswer => ({
      ...found,
      goal: { type: "blend", recoilWeight },
    });
    asked.answers = [
      end(RECOIL_END, answer(40, 50)),
      end(ERGONOMICS_END, answer(60, 70, "mod_magazine")),
    ];
    await open();
    expect(await pick("Lowest recoil")).toHaveAttribute("aria-pressed", "true");
    expect(picks().getAllByRole("button")).toHaveLength(2);
  });

  it("opens the pick as a new build, and leaves yours", async () => {
    const { user, router } = await open();
    const stored = localStorage.getItem("tg:build:mine");
    await user.click(await pick("Highest ergonomics"));
    await user.click(result().getByRole("button", { name: "Open as a new build" }));
    await waitFor(() => expect(router.state.location.pathname).not.toBe("/builds/mine"));
    expect(router.state.location.search).toEqual({});
    expect(
      await screen.findByRole("heading", { level: 1, name: "Auto build, highest ergonomics" }),
    ).toBeInTheDocument();
    expect(localStorage.getItem("tg:build:mine")).toBe(stored);
    expect(readSavedBuilds().builds).toHaveLength(2);
  });

  it("says when the browser won't store a new build", async () => {
    const { user } = await open();
    await pick("Balanced");
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("full");
    });
    await user.click(result().getByRole("button", { name: "Open as a new build" }));
    expect(result().getByRole("alert")).toHaveTextContent(/didn't let us save the build/);
  });

  it("hands the pick and yours to Compare", async () => {
    const { user, router } = await open("PMAG D60");
    await user.click(await pick("Highest ergonomics"));
    await user.click(result().getByRole("button", { name: "Compare with mine" }));
    await waitFor(() => expect(router.state.location.pathname).toBe("/builder/compare"));
    expect(
      await screen.findByRole("heading", { name: /^Auto build, highest ergonomics/ }),
    ).toBeInTheDocument();
  });

  it("offers to lock what a pick leaves off", async () => {
    saveTestBuild({ weaponId: PM, attachments: PM_PARTS });
    asked.failure = conflict({ needs: [1] });
    const { user } = await open();
    const ask = await best().findByRole("button", { name: "Don't ask for a magazine" });
    asked.failure = null;
    await user.click(ask);
    expect(await screen.findByText(/^This one leaves your magazine off/)).toBeInTheDocument();
    await user.click(result().getByRole("button", { name: "Lock it" }));
    await waitFor(() => expect(asked.requests).toHaveLength(3));
    expect(asked.requests[2]!.input.constraints.lockedSlots).toEqual(
      new Map([["mod_magazine", PM_PARTS.mod_magazine]]),
    );
    await waitFor(() => expect(use()).toBeInTheDocument());
    expect(screen.queryByText(/leaves your magazine off/)).not.toBeInTheDocument();
  });

  it("doesn't offer to lock a part the player left out", async () => {
    saveTestBuild({ weaponId: PM, attachments: PM_PARTS });
    asked.failure = conflict({ needs: [1] });
    const { user } = await open();
    const ask = await best().findByRole("button", { name: "Don't ask for a magazine" });
    asked.failure = null;
    await user.click(ask);
    await screen.findByText(/^This one leaves your magazine off/);
    await user.type(options().getByRole("searchbox"), "90-93");
    await user.click(options().getAllByRole("button", { name: /^Leave out / })[0]!);
    await waitFor(() => expect(use()).toBeInTheDocument());
    expect(asked.requests.at(-1)!.input.constraints.excluded).toContain(PM_PARTS.mod_magazine);
    expect(result().queryByRole("button", { name: /^Lock/ })).not.toBeInTheDocument();
  });

  it("doesn't offer to lock a part whose mount the player left out", async () => {
    asked.answers = [
      {
        goal: { type: "blend", recoilWeight: RECOIL_END },
        result: {
          ok: true,
          build: { attachments: { mod_magazine: M4A1_24.mod_magazine } },
          stats: {
            ergonomics: 50,
            verticalRecoil: 60,
            horizontalRecoil: 200,
            accuracy: 2,
            weight: 4,
          },
        } as unknown as OptimizationResult,
      },
    ];
    const { user } = await open();
    await screen.findByText(/^This one leaves your .*sights.* off/);
    await user.type(options().getByRole("searchbox"), "bravo4");
    await user.click(options().getAllByRole("button", { name: "Leave out BRAVO4" })[0]!);
    await user.click(await result().findByRole("button", { name: /^Lock/ }));
    const { locked } = readSavedBuild("mine")!;
    expect(locked).toContain("mod_reciever/mod_handguard/mod_scope");
    expect(locked.filter((path) => path.startsWith("mod_reciever/mod_scope"))).toEqual([]);
  });

  it("offers no picks when there is one build", async () => {
    const only = answer(50, 60);
    asked.answers = [RECOIL_END, ERGONOMICS_END].map((recoilWeight) => ({
      ...only,
      goal: { type: "blend", recoilWeight },
    }));
    await open();
    await best().findByRole("heading", { name: "One build is best at both" });
    expect(use()).toBeInTheDocument();
    expect(points()).toHaveLength(1);
    expect(best().queryByRole("group", { name: "Builds to start from" })).not.toBeInTheDocument();
  });

  it("chooses nothing when the run breaks part way", async () => {
    asked.answers = [answer(50, 60)];
    asked.unfinished = true;
    await open();
    await waitFor(() => expect(points()).toHaveLength(1));
    const logged = vi.spyOn(console, "error").mockImplementation(() => {});
    act(() => asked.send({ type: "error", message: "It broke." }));
    expect(best().getByRole("alert")).toHaveTextContent(BROKE);
    expect(logged.mock.calls).toEqual([["Auto build failed", "It broke."]]);
    expect(screen.queryByRole("region", { name: "The build you picked" })).not.toBeInTheDocument();
  });

  it("offers another try when the solver breaks", async () => {
    asked.breaks = true;
    vi.spyOn(console, "error").mockImplementation(() => {});
    const { user } = await open();
    expect((await best().findByRole("alert")).firstChild).toHaveTextContent(BROKE);
    asked.breaks = false;
    await user.click(best().getByRole("button", { name: "Try again" }));
    await pick("Balanced");
  });
});

describe("what it costs", () => {
  it("prices a build as the strip will once it is yours, and says what your price leaves out", async () => {
    const { user } = await open();
    await pick("Balanced");
    await user.click(options().getByRole("switch", { name: "Only parts I can buy" }));
    await user.click(await pick("Lowest recoil"));
    expect(
      result().getByText("Your build's price leaves out the PMAG D60, which you can't buy."),
    ).toBeInTheDocument();
    const theirs = /₽[\d,]+/.exec(figure("Price")[1]!.textContent)![0];
    await user.click(use());
    await screen.findByRole("region", { name: "All parts" });
    expect(statOf("Price")).toHaveTextContent(theirs);
  });

  it("names the parts past the player's reach, on the price and in the list", async () => {
    const { user } = await open("PMAG D60");
    await pick("Balanced");
    expect(result().getByText(/^It keeps the PMAG D60, which you can't buy\./)).toBeInTheDocument();
    await user.click(options().getByRole("switch", { name: "Only parts I can buy" }));
    await user.click(await pick("Highest ergonomics"));
    expect(
      result().getByText("You can't buy the Ravage yet. The price leaves it out."),
    ).toBeInTheDocument();
    const row = partList().find((li) => li.textContent.includes("Ravage"))!;
    expect(row).toHaveTextContent(/Needs |Only (from|on)/);
  });

  it("says nothing of prices when they fail to load, and takes no limit", async () => {
    pricesFail = true;
    await open("X400U");
    await pick("Balanced");
    expect(use()).toBeEnabled();
    expect(result().queryByRole("row", { name: /^Price/ })).not.toBeInTheDocument();
    expect(result().queryByText(/can't buy/)).not.toBeInTheDocument();
    const spend = options().getByRole("textbox", { name: "What you'll spend" });
    expect(spend).toBeDisabled();
    expect(spend).toHaveAccessibleDescription(/Prices didn't load/);
  });

  it("says when what is typed limits nothing", async () => {
    const { user } = await open("PMAG D60");
    await pick("Balanced");
    const spend = options().getByRole("textbox", { name: "What you'll spend" });
    await user.type(spend, "lots");
    expect(spend).toBeInvalid();
    expect(spend).toHaveAccessibleDescription(/Nothing is limited yet/);
    await user.clear(spend);
    await user.type(spend, "900k");
    expect(spend).not.toHaveAccessibleDescription();
  });
});

describe("what it is asked for", () => {
  it("starts from what the build has", async () => {
    await open();
    await pick("Balanced");
    for (const name of ["Suppressor", "Light or laser", "Foregrip"])
      expect(options().getByRole("switch", { name })).toBeChecked();
    expect(needs(0)).toHaveLength(5);
  });

  it("asks again with what is changed", async () => {
    const { user } = await open();
    await pick("Balanced");
    const sight = within(options().getByRole("group", { name: "Sight" }));
    expect(sight.getAllByRole("radio").filter((r) => (r as HTMLInputElement).checked)).toHaveLength(
      1,
    );
    await user.click(sight.getByRole("radio", { name: "Any" }));
    await user.click(options().getByRole("switch", { name: "Foregrip" }));
    await waitFor(() => expect(needs(-1)).toHaveLength(4));
  });

  it("waits for prices before anything can be set", async () => {
    let release: () => void = () => {};
    const held = new Promise<void>((resolve) => (release = resolve));
    const prices = async () => {
      await held;
      return builderData.prices();
    };
    await renderRoute(LINK, { builderData: { ...builderData, prices } });
    const only = await screen.findByRole("switch", { name: "Only parts I can buy" });
    expect(only).toBeDisabled();
    expect(asked.requests).toHaveLength(0);
    release();
    await waitFor(() => expect(only).toBeEnabled());
  });

  it("shows a pistol only what it can have", async () => {
    saveTestBuild({ weaponId: PM, attachments: PM_PARTS });
    await open();
    await waitFor(() => expect(use()).toBeInTheDocument());
    expect(options().queryByRole("switch", { name: "Foregrip" })).not.toBeInTheDocument();
    const shown = options()
      .queryAllByRole("group")
      .map((g) => within(g).getAllByRole("radio").length);
    // "Any" is never the only choice.
    for (const count of shown) expect(count).toBeGreaterThan(1);
  });

  it("keeps and leaves out parts by name, one or the other", async () => {
    const { user } = await open();
    await pick("Balanced");
    const search = options().getByRole("searchbox", { name: "Parts to keep or leave out" });
    await user.type(search, "casv 6");
    await user.click(options().getByRole("button", { name: /^Keep CASV 6/ }));
    expect(options().getByRole("button", { name: /^Keep CASV 6"$/ })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    expect(chips()).toEqual(['Keep CASV 6"']);
    await waitFor(() => expect(needs(-1)).toContainEqual(new Set(["59e0bed186f774156f04ce84"])));
    await user.click(options().getByRole("button", { name: /^Leave out CASV 6"$/ }));
    expect(chips()).toEqual(['Leave out CASV 6"']);
    await waitFor(() =>
      expect(asked.requests.at(-1)!.input.constraints.excluded).toContain(
        "59e0bed186f774156f04ce84",
      ),
    );
    await user.click(options().getByRole("button", { name: 'Leave out CASV 6", remove' }));
    expect(options().queryByRole("list", { name: "Kept and left out" })).not.toBeInTheDocument();
    expect(search).toHaveFocus();
  });

  it("shows the build's locks as kept parts, and removing one unlocks it", async () => {
    const { user } = await open("PMAG D60", "BRAVO4");
    await pick("Balanced");
    expect(chips()).toEqual(["Keep PMAG D60", "Keep BRAVO4"]);
    await user.click(options().getByRole("button", { name: "Keep BRAVO4, remove" }));
    expect(chips()).toEqual(["Keep PMAG D60"]);
    expect(readSavedBuild("mine")!.locked).toEqual(["mod_magazine"]);
    // Leaving out a part that is locked unlocks it: no build could do both.
    await user.type(options().getByRole("searchbox"), "pmag d60");
    await user.click(options().getByRole("button", { name: "Leave out PMAG D60" }));
    expect(chips()).toEqual(["Leave out PMAG D60"]);
    expect(readSavedBuild("mine")!.locked).toEqual([]);
  });
});

describe("a part left out, then locked", () => {
  it("is kept, wherever the lock came from", async () => {
    const { user } = await open();
    await pick("Balanced");
    await user.type(options().getByRole("searchbox"), "pmag d60");
    await user.click(options().getByRole("button", { name: "Leave out PMAG D60" }));
    expect(chips()).toEqual(["Leave out PMAG D60"]);
    await user.click(back());
    await user.click(await waitFor(() => cardWith("PMAG D60")));
    await user.click(screen.getByRole("button", { name: "Lock PMAG D60" }));
    await user.click(autoButton());
    await pick("Balanced");
    expect(chips()).toEqual(["Keep PMAG D60"]);
    expect(asked.requests.at(-1)!.input.constraints.excluded?.size).toBe(0);
    // Unlocking it does not leave it out again.
    await user.click(options().getByRole("button", { name: "Keep PMAG D60, remove" }));
    expect(options().queryByRole("list", { name: "Kept and left out" })).not.toBeInTheDocument();
  });
});

describe("when nothing fits", () => {
  const refusal = () => best().findByRole("alert");

  it("drops a must-have no build can have", async () => {
    asked.failure = conflict({});
    const { user } = await open();
    const alert = within(await refusal());
    expect(screen.queryByRole("button", { name: "Use this build" })).not.toBeInTheDocument();
    asked.failure = null;
    await user.click(alert.getByRole("button", { name: "Don't ask for a suppressor" }));
    expect(
      screen.getByRole("heading", { level: 2, name: /^Working out|best builds/ }),
    ).toHaveFocus();
    await pick("Balanced");
    expect(needs(1)).toHaveLength(4);
  });

  it("drops must-haves together when no single one is enough, and warns of the locks", async () => {
    asked.failure = conflict({ needs: [0, 2], alone: false, locksToo: true });
    const { user } = await open("PMAG D60");
    const alert = await refusal();
    expect(alert).toHaveTextContent("a suppressor and a foregrip");
    expect(alert).toHaveTextContent(/parts you locked get in the way as well/);
    expect(within(alert).queryByRole("button", { name: /a suppressor/ })).not.toBeInTheDocument();
    asked.failure = null;
    await user.click(within(alert).getByRole("button", { name: "Ask for none of these" }));
    await pick("Balanced");
    expect(needs(1)).toHaveLength(3);
  });

  it("lets go of iron sights when they are what leaves every optic out", async () => {
    const { user } = await open();
    await pick("Balanced");
    asked.failure = {
      ok: false,
      reason: "excluded-conflict",
      message: "Every complete build needs a part you left out.",
    };
    await user.click(options().getByRole("radio", { name: "Irons" }));
    const alert = await refusal();
    expect(alert).not.toHaveTextContent(/left out/);
    expect(within(alert).queryByRole("button", { name: /left out/ })).not.toBeInTheDocument();
    asked.failure = null;
    await user.click(within(alert).getByRole("button", { name: "Don't ask for iron sights" }));
    await pick("Balanced");
    expect(options().getByRole("radio", { name: "Irons" })).not.toBeChecked();
  });

  it("offers to let go of iron sights when another must-have is what they stop", async () => {
    const { user } = await open();
    await pick("Balanced");
    asked.failure = conflict({ needs: [2] });
    await user.click(options().getByRole("radio", { name: "Irons" }));
    const alert = within(await refusal());
    expect(alert.getByRole("button", { name: "Don't ask for a foregrip" })).toBeInTheDocument();
    expect(alert.getByRole("button", { name: "Don't ask for iron sights" })).toBeInTheDocument();
  });

  it("allows the parts left out again", async () => {
    const { user } = await open();
    await pick("Balanced");
    asked.failure = {
      ok: false,
      reason: "excluded-conflict",
      message: "Every complete build needs a part you left out.",
    };
    await user.type(options().getByRole("searchbox"), "ubr gen2");
    await user.click(options().getAllByRole("button", { name: /^Leave out / })[0]!);
    const alert = await refusal();
    expect(alert).toHaveTextContent("Every complete build you can buy needs a part you left out.");
    asked.failure = null;
    await user.click(within(alert).getByRole("button", { name: "Allow the parts you left out" }));
    await pick("Balanced");
    expect(options().queryByRole("list", { name: "Kept and left out" })).not.toBeInTheDocument();
  });

  it("lets go of a part asked to be kept", async () => {
    const { user } = await open();
    await pick("Balanced");
    asked.failure = conflict({ needs: [0, 5] });
    await user.type(options().getByRole("searchbox"), "casv 6");
    await user.click(options().getByRole("button", { name: /^Keep CASV 6/ }));
    const alert = within(await refusal());
    expect(alert.getByRole("button", { name: "Don't ask for a suppressor" })).toBeInTheDocument();
    asked.failure = null;
    await user.click(alert.getByRole("button", { name: "Don't keep the CASV 6\"" }));
    await pick("Balanced");
    expect(options().queryByRole("list", { name: "Kept and left out" })).not.toBeInTheDocument();
  });

  it("offers every cause when a lock can't stand with iron sights", async () => {
    const { user } = await open("T-1");
    await pick("Balanced");
    await user.click(options().getByRole("radio", { name: "Irons" }));
    // The real solver: what the T-1 sits on are optics, which iron sights leave out.
    const alert = await refusal();
    expect(alert).toHaveTextContent(
      "No complete build you can buy has everything else you asked for and keeps every part you locked.",
    );
    expect(within(alert).getByRole("button", { name: "Unlock T-1" })).toBeInTheDocument();
    expect(within(alert).queryByRole("button", { name: /left out/ })).not.toBeInTheDocument();
    await user.click(within(alert).getByRole("button", { name: "Don't ask for iron sights" }));
    await pick("Balanced");
    expect(chips()).toEqual(["Keep T-1"]);
  });

  it("offers every cause when what a locked part sits on is left out", async () => {
    const { user } = await open("AMM");
    await pick("Balanced");
    await user.type(options().getByRole("searchbox"), "bravo4");
    await user.click(options().getAllByRole("button", { name: "Leave out BRAVO4" })[0]!);
    const alert = within(await refusal());
    expect(alert.getByRole("button", { name: "Unlock AMM" })).toBeInTheDocument();
    await user.click(alert.getByRole("button", { name: "Allow the parts you left out" }));
    await pick("Balanced");
    expect(chips()).toEqual(["Keep AMM"]);
  });

  it("offers to allow the parts left out when a must-have has none left", async () => {
    saveTestBuild({ weaponId: PM, attachments: PM_PARTS });
    const { user } = await open();
    await waitFor(() => expect(use()).toBeInTheDocument());
    asked.failure = conflict({ needs: [1] });
    await user.type(options().getByRole("searchbox"), "90-93");
    await user.click(options().getAllByRole("button", { name: /^Leave out / })[0]!);
    const alert = within(await refusal());
    expect(alert.getByRole("button", { name: "Don't ask for a magazine" })).toBeInTheDocument();
    asked.failure = null;
    await user.click(alert.getByRole("button", { name: "Allow the parts you left out" }));
    await waitFor(() => expect(use()).toBeInTheDocument());
    expect(options().queryByRole("list", { name: "Kept and left out" })).not.toBeInTheDocument();
  });

  it("says a limit is too low, and clears it", async () => {
    const { user } = await open("PMAG D60");
    await pick("Balanced");
    const spend = options().getByRole("textbox", { name: "What you'll spend" });
    await user.type(spend, "1000");
    const alert = await refusal();
    expect(alert).toHaveTextContent(/^The gun alone costs you ₽[\d,]+, over your ₽1,000 limit\./);
    await user.clear(spend);
    await user.type(spend, "100k");
    await waitFor(async () =>
      expect(await refusal()).toHaveTextContent(
        /^The cheapest build you can buy with everything you asked for costs ₽[\d,]+, over your ₽100,000 limit\./,
      ),
    );
    await user.click(best().getByRole("button", { name: "Clear the spend limit" }));
    await pick("Balanced");
    expect(spend).toHaveValue("");
  });

  it("offers to unlock a part, or to go past what the player can buy", async () => {
    asked.failure = lockConflict("mod_magazine");
    const { user } = await open("PMAG D60");
    const alert = within(await refusal());
    expect(
      alert.getByText(/^No complete build you can buy .*keeps every part you locked\.$/),
    ).toBeInTheDocument();
    expect(alert.getByRole("button", { name: "Unlock PMAG D60" })).toBeInTheDocument();
    asked.failure = null;
    await user.click(alert.getByRole("button", { name: "Include parts I can't buy" }));
    await pick("Balanced");
    expect(options().getByRole("switch", { name: "Only parts I can buy" })).not.toBeChecked();
    expect(chips()).toEqual(["Keep PMAG D60"]);
  });
});
