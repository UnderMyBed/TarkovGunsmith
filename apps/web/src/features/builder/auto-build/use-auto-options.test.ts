// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, renderHook } from "@testing-library/react";
import { partsById, type AttachablePart } from "@tarkov/data";
import type * as TarkovData from "@tarkov/data";
import { LL2_PROFILE } from "../../../test/m4a1-24.js";
import { tinyTree } from "../../../test/tiny-tree.js";
import type { BenchParts } from "../bench/swap-options.js";
import type { UseBuilderStateResult } from "../useBuilderState.js";
import type { AutoBuildReply, AutoBuildRequest } from "./auto-build-protocol.js";
import { optionsThisVisit, useAutoOptions } from "./use-auto-options.js";

const KINDS = {
  suppressor: new Set(["can"]),
  foregrip: new Set<string>(),
  light: new Set(["laser"]),
  ironSight: new Set<string>(),
};
vi.mock("@tarkov/data", async () => ({
  ...(await vi.importActual<typeof TarkovData>("@tarkov/data")),
  usePartKinds: () => KINDS,
}));

interface FakeWorker {
  onmessage: ((event: { data: AutoBuildReply }) => void) | null;
  request: AutoBuildRequest | null;
  terminate: () => void;
  postMessage: (request: AutoBuildRequest) => void;
}
const workers = vi.hoisted((): FakeWorker[] => []);
vi.mock("./auto-build-worker.js", () => ({
  startAutoBuildWorker: () => {
    const worker: FakeWorker = {
      onmessage: null,
      request: null,
      terminate: () => {},
      postMessage: (request) => (worker.request = request),
    };
    workers.push(worker);
    return worker;
  },
}));

beforeEach(() => vi.useFakeTimers());
afterEach(() => {
  cleanup();
  optionsThisVisit.clear();
  workers.length = 0;
  vi.useRealTimers();
});

const part = (id: string) =>
  ({
    id,
    shortName: id,
    types: [],
    buyFor: [{ vendor: { __typename: "FleaMarket" }, priceRUB: 1 }],
    properties: { propertiesType: "ItemPropertiesWeaponMod" },
  }) as unknown as AttachablePart;
const bench = {
  weapon: { id: "gun", buyFor: [], types: [], properties: {}, defaultAmmo: null },
  parts: partsById([part("can"), part("laser")]),
  tree: tinyTree("gun", [
    { nameId: "mod_muzzle", items: ["can"] },
    { nameId: "mod_tactical", items: ["laser"] },
  ]),
} as unknown as BenchParts;
const NO_PRESETS: never[] = [];
const builderWith = (over: object = {}) =>
  ({
    attachments: { mod_muzzle: "can", mod_tactical: "laser" },
    resolved: null,
    locked: [],
    gate: null,
    weaponPresets: NO_PRESETS,
    prices: { state: "ready", asOf: "" },
    ...over,
  }) as unknown as UseBuilderStateResult;

function setup(initial: { builder: UseBuilderStateResult; open: boolean }) {
  const hook = renderHook(({ builder, open }) => useAutoOptions(builder, bench, open, "mine"), {
    initialProps: initial,
  });
  const reply = (minErgonomics: number) =>
    act(() =>
      workers.at(-1)!.onmessage?.({
        data: {
          type: "answer",
          goal: { type: "level", minErgonomics },
          result: { ok: false, reason: "timeout" },
        },
      }),
    );
  return { ...hook, reply };
}
const limits = () => workers.at(-1)!.request!.input.constraints;

describe("useAutoOptions", () => {
  it("starts from the build as it is when first opened, once prices are in", () => {
    const loading = builderWith({ prices: { state: "loading" } });
    const { result, rerender } = setup({ builder: builderWith(), open: false });
    expect(result.current.options).toBeNull();
    rerender({ builder: loading, open: true });
    expect(result.current.options).toBeNull();
    expect(workers).toHaveLength(0);
    rerender({ builder: builderWith({ attachments: { mod_muzzle: "can" } }), open: true });
    expect(result.current.options).toMatchObject({ suppressor: true, light: false });
    expect(result.current.asks.map((a) => a.label)).toEqual(["a suppressor"]);
    expect(limits().needs).toEqual([new Set(["can"])]);
    // The build changing later asks nothing again.
    rerender({ builder: builderWith({ attachments: {} }), open: true });
    expect(workers).toHaveLength(1);
  });

  it("starts from the build as it is each time it opens, until the player changes an option", () => {
    const bare = builderWith({ attachments: {} });
    const { result, rerender, unmount, reply } = setup({ builder: builderWith(), open: true });
    reply(1);
    // The same build asks the same, so what was found stays.
    rerender({ builder: builderWith(), open: false });
    rerender({ builder: builderWith(), open: true });
    expect(result.current.run.answers).toHaveLength(1);
    rerender({ builder: bare, open: false });
    rerender({ builder: bare, open: true });
    expect(result.current.options).toMatchObject({ suppressor: false, light: false });

    act(() => result.current.change((o) => ({ ...o, light: true })));
    rerender({ builder: builderWith(), open: false });
    rerender({ builder: builderWith(), open: true });
    expect(result.current.options).toMatchObject({ suppressor: false, light: true });
    unmount();
    const again = setup({ builder: builderWith(), open: true });
    expect(again.result.current.options).toMatchObject({ suppressor: false, light: true });
  });

  it("remembers nothing for the visit that the player did not change", () => {
    setup({ builder: builderWith(), open: true }).unmount();
    const { result } = setup({ builder: builderWith({ attachments: {} }), open: true });
    expect(result.current.options).toMatchObject({ suppressor: false, light: false });
  });

  it("never shows old answers against an option changed while they stream in", () => {
    const { result, reply } = setup({ builder: builderWith(), open: true });
    reply(1);
    expect(result.current.run.answers).toHaveLength(1);
    const old = workers[0]!;
    act(() => result.current.change(result.current.asks[0]!.clear));
    expect(result.current.run).toMatchObject({ answers: [], done: false });
    expect(result.current.asks.map((a) => a.label)).toEqual(["a light or laser"]);
    act(() => old.onmessage?.({ data: { type: "done" } }));
    expect(result.current.run).toMatchObject({ answers: [], done: false });
    expect(limits().needs).toEqual([new Set(["laser"])]);
  });

  it("drops the answers as soon as another budget is typed, and searches when typing stops", () => {
    const { result, reply } = setup({ builder: builderWith(), open: true });
    const type = (budgetText: string) =>
      act(() => result.current.change((o) => ({ ...o, budgetText })));
    reply(1);
    type("lots");
    expect(result.current).toMatchObject({ budget: null, budgetUnread: true });
    expect(result.current.run.answers).toHaveLength(1);
    type("40k");
    expect(result.current).toMatchObject({ budget: 40_000, budgetUnread: false });
    expect(result.current.run.answers).toEqual([]);
    expect(workers).toHaveLength(1);
    act(() => {
      vi.advanceTimersByTime(400);
    });
    expect(workers).toHaveLength(2);
    expect(limits().budgetRub).toBe(40_000);
    type("");
    expect(workers).toHaveLength(3);
    expect(limits()).not.toHaveProperty("budgetRub");
  });

  it("searches past what the player can buy when told to", () => {
    const gate = { ...LL2_PROFILE };
    const { result } = setup({ builder: builderWith({ gate }), open: true });
    expect(limits().profile).toBe(gate);
    act(() => result.current.change((o) => ({ ...o, onlyBuyable: false })));
    expect(workers).toHaveLength(2);
    expect(limits().profile).toBeNull();
  });

  it("starts again when a part is locked or unlocked", () => {
    const { result, rerender, reply } = setup({ builder: builderWith(), open: true });
    reply(1);
    rerender({ builder: builderWith({ locked: ["mod_muzzle"] }), open: true });
    expect(result.current.run.answers).toEqual([]);
    expect(workers).toHaveLength(2);
    expect(limits().lockedSlots).toEqual(new Map([["mod_muzzle", "can"]]));
    rerender({ builder: builderWith(), open: true });
    expect(workers).toHaveLength(3);
    expect(limits().lockedSlots?.size).toBe(0);
  });

  it("searches without prices when they fail to load, and limits nothing by them", () => {
    const failed = builderWith({ prices: { state: "error", message: "down" } });
    const { result } = setup({ builder: failed, open: true });
    expect(result.current.options).toMatchObject({ suppressor: true, light: true });
    expect(result.current.pricesReady).toBe(false);
    expect(workers).toHaveLength(1);
    act(() => result.current.change((o) => ({ ...o, budgetText: "40k" })));
    expect(result.current.budget).toBeNull();
    expect(workers).toHaveLength(1);
    expect(limits()).not.toHaveProperty("budgetRub");
  });
});
