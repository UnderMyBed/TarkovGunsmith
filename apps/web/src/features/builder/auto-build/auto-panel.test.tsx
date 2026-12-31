// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { staticBuilderDataSource, type BuilderDataSource } from "@tarkov/data";
import { fittedParts, statOf } from "../../../test/build-page.js";
import { capturedBuilderData } from "../../../test/captured-data.js";
import { LL2_PROFILE, M4A1, M4A1_24 } from "../../../test/m4a1-24.js";
import { renderRoute } from "../../../test/render-route.js";
import { DRAFT_KEY } from "../build-draft.js";
import type { AutoBuildReply, AutoBuildRequest } from "./auto-build-protocol.js";

/* Auto build on the 24-part M4A1, through the real `/builder` route and the real solver. jsdom has
 * no workers, so the solver runs here, a tick after it is asked. */

const asked = vi.hoisted(() => ({ requests: [] as unknown[], breaks: false }));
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
            else answerAutoBuild(request, post);
          });
        },
      };
      return worker;
    },
  };
});

let builderData: BuilderDataSource;
beforeAll(async () => {
  const { snapshot, prices } = await capturedBuilderData();
  builderData = staticBuilderDataSource(snapshot, prices);
});

beforeEach(() => {
  asked.requests = [];
  asked.breaks = false;
  localStorage.setItem("tg:builder-mode", "progression");
  localStorage.setItem("tg:player-profile", JSON.stringify(LL2_PROFILE));
  const createdAt = "2026-12-30T00:00:00.000Z";
  localStorage.setItem(
    DRAFT_KEY,
    JSON.stringify({
      draft: 1,
      writtenAt: 1,
      build: { version: 6, weaponId: M4A1, attachments: M4A1_24, orphaned: [], createdAt },
    }),
  );
});
afterEach(() => {
  cleanup();
  localStorage.clear();
  sessionStorage.clear();
});

async function open(...locks: string[]) {
  const view = await renderRoute("/builder", { builderData });
  await waitFor(() => expect(fittedParts()).toHaveLength(24));
  const user = userEvent.setup();
  for (const name of locks) await user.click(screen.getByRole("button", { name: `Lock ${name}` }));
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
    for (const name of ["Lock PMAG D60", "Lock BRAVO4"]) {
      expect(screen.getByRole("button", { name })).toHaveAttribute("aria-pressed", "true");
    }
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
    const { user } = await open();
    await picks();
    expect(
      panel().getByText(/^Some of these leave your magazine and lights off/),
    ).toBeInTheDocument();
    await user.click(panel().getByRole("button", { name: "Lock them" }));
    await waitFor(() => expect(asked.requests).toHaveLength(2));
    expect(screen.getByRole("button", { name: "Lock X400U" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    await picks();
    expect(panel().queryByText(/^Some of these leave/)).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Undo" }));
    expect(screen.getByRole("button", { name: "Lock X400U" })).toHaveAttribute(
      "aria-pressed",
      "false",
    );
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
    expect(panel().queryByRole("alert")).not.toBeInTheDocument();
  });

  it("goes past what the player can buy when asked to, and says which parts", async () => {
    const { user } = await open();
    await picks();
    await user.click(panel().getByRole("checkbox", { name: "Only parts I can buy" }));
    await user.click(await pick(/^Highest ergonomics.*Price not known/));
    expect(panel().getByText(/^You can't buy the .* yet\.$/)).toBeInTheDocument();
    expect(panel().getByText(/^No known price for the /)).toBeInTheDocument();
  });

  it("has the lightest and most accurate builds under other goals", async () => {
    const { user } = await open("PMAG D60");
    await picks();
    await user.click(panel().getByText("Other goals"));
    const others = within(await panel().findByRole("list", { name: "Other goals" }));
    expect(await others.findByRole("button", { name: /^Lightest/ })).toBeInTheDocument();
    expect(await others.findByRole("button", { name: /^Most accurate.* MOA/ })).toBeInTheDocument();
  });

  it("hands the build and yours to Compare", async () => {
    const { user, router } = await open("PMAG D60");
    await user.click(await pick(/^Highest ergonomics/));
    await user.click(panel().getByRole("button", { name: "Compare" }));
    await waitFor(() => expect(router.state.location.pathname).toBe("/builder/compare"));
    await waitFor(() => expect(sessionStorage.getItem("compare:rightPrefill")).toBeNull());
    expect((await screen.findAllByText(/M4A1/)).length).toBeGreaterThan(1);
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
