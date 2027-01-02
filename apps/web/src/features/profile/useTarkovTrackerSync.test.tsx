// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { afterEach, beforeEach, describe, it, expect, vi } from "vitest";
import { act, cleanup, renderHook } from "@testing-library/react";
import {
  clearPlayerProfile,
  DEFAULT_PROFILE,
  readQuestProgress,
  setPlayerProfile,
  setQuestProgress,
  type ImportedHideout,
  type ImportQuest,
} from "@tarkov/data";
import { useTarkovTrackerSync } from "./useTarkovTrackerSync.js";

const STORAGE_KEY = "tg:tarkovtracker-token";

function renderSync() {
  return renderHook(() => useTarkovTrackerSync({ onImport: vi.fn(), quests: [] }));
}

beforeEach(() => localStorage.clear());
afterEach(() => {
  cleanup();
  localStorage.clear();
});

describe("useTarkovTrackerSync initial state", () => {
  it("starts disconnected when no token is stored", () => {
    const { result } = renderSync();
    expect(result.current.state).toBe("disconnected");
  });

  it("starts connected when a token is already stored in this browser", () => {
    // The regression: the initializer used to read the stored token and then return
    // `{ state: "disconnected" }` from BOTH ternary branches, so a returning visitor who
    // had already connected was shown the Connect button again — with Re-sync and
    // Disconnect unreachable — while their token sat in localStorage the whole time.
    localStorage.setItem(STORAGE_KEY, "tt-token");
    const { result } = renderSync();
    expect(result.current.state).toBe("connected");
    expect(result.current.detail).toEqual({ state: "connected" });
  });

  it("does not fetch on mount — re-syncing stays an explicit user action", () => {
    const fetchSpy = vi.fn();
    vi.stubGlobal("fetch", fetchSpy);
    localStorage.setItem(STORAGE_KEY, "tt-token");
    renderSync();
    expect(fetchSpy).not.toHaveBeenCalled();
    vi.unstubAllGlobals();
  });

  it("returns to disconnected once the token is cleared", () => {
    localStorage.setItem(STORAGE_KEY, "tt-token");
    const { result } = renderSync();
    act(() => result.current.disconnect());
    expect(localStorage.getItem(STORAGE_KEY)).toBeNull();
    expect(result.current.state).toBe("disconnected");
  });
});

describe("useTarkovTrackerSync — the quest list loads after the progression", () => {
  const progression = {
    tasksProgress: [
      { id: "5a03296886f774569778596a", complete: true },
      { id: "5936d90786f7742b1420ba5b", complete: true },
    ],
    taskObjectivesProgress: [],
    playerLevel: 30,
    pmcFaction: "USEC",
  };
  const quests: ImportQuest[] = [
    { id: "5a03296886f774569778596a", slug: "i-need-more-power", faction: null, steps: [] },
  ];
  /** The Vents' first level, which only takes money. */
  const stations: ImportedHideout["stations"] = [
    {
      id: "5d473c1e081959000e530190",
      slug: "vents",
      name: "Vents",
      picture: "",
      levels: [
        {
          id: "5d473c1e081959000e530190-1",
          seconds: 0,
          items: [],
          cash: [{ item: "5449016a4bdc2d6f028b456f", count: 25000 }],
          stations: [],
          traders: [],
          skills: [],
          gives: [],
        },
      ],
    },
  ];

  afterEach(() => vi.unstubAllGlobals());

  it("waits in syncing, then finishes once the quests arrive instead of sticking", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        new Response(JSON.stringify({ data: progression, meta: { self: "sync" } }), {
          status: 200,
        }),
      ),
    );
    const onImport = vi.fn();
    const { result, rerender } = renderHook(
      ({ list }: { list: ImportQuest[] | undefined }) =>
        useTarkovTrackerSync({ onImport, quests: list }),
      { initialProps: { list: undefined as ImportQuest[] | undefined } },
    );

    await act(() => result.current.connect("tt-token"));
    expect(result.current.state).toBe("syncing");
    expect(onImport).not.toHaveBeenCalled();

    rerender({ list: quests });
    expect(result.current.detail).toMatchObject({
      state: "synced",
      doneCount: 1,
      startedCount: 0,
      failedCount: 0,
      questCount: 1,
      playerLevel: 30,
    });
    expect(onImport).toHaveBeenCalledTimes(1);
    expect(onImport.mock.calls[0]![0]).toMatchObject({
      done: ["i-need-more-power"],
      level: 30,
      flea: true,
    });
    // A progression parked for the quest list keeps what started it.
    expect(onImport.mock.calls[0]![1]).toBe("connect");

    // A later quest-list change does not replay the finished sync.
    rerender({ list: [...quests] });
    expect(onImport).toHaveBeenCalledTimes(1);
  });

  const ok = () =>
    new Response(JSON.stringify({ data: progression, meta: { self: "sync" } }), { status: 200 });

  function renderWith(initial: { list?: ImportQuest[]; error?: Error | null }) {
    const onImport = vi.fn();
    const rendered = renderHook(
      ({ list, error }: { list?: ImportQuest[]; error?: Error | null }) =>
        useTarkovTrackerSync({ onImport, quests: list, questsError: error ?? null }),
      { initialProps: initial },
    );
    return { onImport, ...rendered };
  }

  it("counts every quest but the other side's, by the side the player set here first", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockImplementation(() => Promise.resolve(ok())),
    );
    const { result } = renderWith({
      list: [
        ...quests,
        { id: "5b478eca86f7744642012254", slug: "vitamins-bear", faction: "BEAR", steps: [] },
        { id: "639135c3744e452011470807", slug: "house-arrest-usec", faction: "USEC", steps: [] },
        { id: "5ac244eb86f7741356335af1", slug: "gunsmith-m4a1-usec", faction: "USEC", steps: [] },
      ],
    });
    await act(() => result.current.connect("tt-token"));
    expect(result.current.detail).toMatchObject({ doneCount: 1, questCount: 3 });

    setQuestProgress({ ...readQuestProgress().progress, faction: "BEAR" });
    await act(() => result.current.reSync());
    expect(result.current.detail).toMatchObject({ doneCount: 1, questCount: 2 });
  });

  it("says a sync was a connect or a re-sync, so only a connect is applied as a choice", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockImplementation(() => Promise.resolve(ok())),
    );
    const { result, onImport } = renderWith({ list: quests });

    await act(() => result.current.connect("tt-token"));
    await act(() => result.current.reSync());
    expect(onImport.mock.calls.map((call) => call[1] as unknown)).toEqual(["connect", "resync"]);
  });

  it("drops a progression that arrives after the page has closed", async () => {
    let answer: (r: Response) => void = () => undefined;
    vi.stubGlobal(
      "fetch",
      vi.fn(() => new Promise<Response>((resolve) => (answer = resolve))),
    );
    const { result, onImport, unmount } = renderWith({ list: quests });
    let syncing: Promise<void> = Promise.resolve();
    act(() => {
      syncing = result.current.connect("tt-token");
    });
    unmount();
    answer(ok());
    await syncing;
    expect(onImport).not.toHaveBeenCalled();
    // The import can be run again without pasting it.
    expect(localStorage.getItem(STORAGE_KEY)).toBe("tt-token");
  });

  it("forgets a token TarkovTracker refuses, and keeps one it was only too busy for", async () => {
    const answers = [429, 401];
    vi.stubGlobal(
      "fetch",
      vi.fn(() => Promise.resolve(new Response("{}", { status: answers.shift()! }))),
    );
    const { result } = renderWith({ list: quests });
    await act(() => result.current.connect("tt-token"));
    expect(localStorage.getItem(STORAGE_KEY)).toBe("tt-token");
    await act(() => result.current.reSync());
    expect(result.current.detail).toMatchObject({ kind: "token-invalid" });
    expect(localStorage.getItem(STORAGE_KEY)).toBeNull();
  });

  it("drops a progression that arrives after disconnect: no profile write, no synced", async () => {
    let answer: (r: Response) => void = () => undefined;
    vi.stubGlobal(
      "fetch",
      vi.fn(() => new Promise<Response>((resolve) => (answer = resolve))),
    );
    const { result, onImport } = renderWith({ list: quests });

    let syncing: Promise<void> = Promise.resolve();
    act(() => {
      syncing = result.current.connect("tt-token");
    });
    expect(result.current.state).toBe("syncing");
    act(() => result.current.disconnect());
    await act(async () => {
      answer(ok());
      await syncing;
    });

    expect(result.current.state).toBe("disconnected");
    expect(onImport).not.toHaveBeenCalled();
  });

  it("does not bring back a profile the player removed while it was on its way", async () => {
    let answer: (r: Response) => void = () => undefined;
    vi.stubGlobal(
      "fetch",
      vi.fn(() => new Promise<Response>((resolve) => (answer = resolve))),
    );
    setPlayerProfile(DEFAULT_PROFILE);
    const { result, onImport } = renderWith({ list: quests });
    let syncing: Promise<void> = Promise.resolve();
    act(() => {
      syncing = result.current.connect("tt-token");
    });
    clearPlayerProfile();
    await act(async () => {
      answer(ok());
      await syncing;
    });
    expect(onImport).not.toHaveBeenCalled();
    expect(result.current.state).toBe("connected");
  });

  it("never lets a parked older progression turn a newer sync's error into synced", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(ok())
      .mockRejectedValueOnce(new TypeError("offline"));
    vi.stubGlobal("fetch", fetchMock);
    const { result, rerender, onImport } = renderWith({});

    await act(() => result.current.connect("tt-token"));
    expect(result.current.state).toBe("syncing"); // parked: no quest list yet
    await act(() => result.current.reSync());
    expect(result.current.state).toBe("error");

    rerender({ list: quests });
    expect(result.current.state).toBe("error");
    expect(onImport).not.toHaveBeenCalled();
  });

  it("fails a parked progression when the quest list fails to load, instead of syncing forever", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(ok()));
    const { result, rerender, onImport } = renderWith({});

    await act(() => result.current.connect("tt-token"));
    expect(result.current.state).toBe("syncing");

    rerender({ error: new Error("snapshot unavailable") });
    expect(result.current.detail).toMatchObject({ state: "error", kind: "quest-list" });
    expect(onImport).not.toHaveBeenCalled();
  });

  it("fails at once when the quest list has already failed by the time the progression arrives", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(ok()));
    const { result, onImport } = renderWith({ error: new Error("snapshot unavailable") });

    await act(() => result.current.connect("tt-token"));
    expect(result.current.detail).toMatchObject({ state: "error", kind: "quest-list" });
    expect(onImport).not.toHaveBeenCalled();
  });

  describe("with a hideout in it", () => {
    interface Props {
      list?: ImportQuest[];
      stations?: ImportedHideout["stations"];
      stationsError?: Error;
    }
    function renderHideout(initial: Props) {
      const hideoutModulesProgress = [{ id: "5d473c1e081959000e530190-1", complete: true }];
      const body = JSON.stringify({ data: { ...progression, hideoutModulesProgress } });
      vi.stubGlobal(
        "fetch",
        vi.fn(() => Promise.resolve(new Response(body))),
      );
      const onImport = vi.fn();
      const rendered = renderHook(
        ({ list, ...hideout }: Props) =>
          useTarkovTrackerSync({ onImport, quests: list, ...hideout }),
        { initialProps: initial },
      );
      return { onImport, ...rendered };
    }

    it("waits for the quests and the hideout data, whichever comes last", async () => {
      const { result, rerender, onImport } = renderHideout({});
      await act(() => result.current.connect("tt-token"));
      rerender({ list: quests });
      expect(result.current.state).toBe("syncing");
      expect(onImport).not.toHaveBeenCalled();
      rerender({ list: quests, stations });
      expect(result.current.detail).toMatchObject({
        state: "synced",
        doneCount: 1,
        hideout: { stations: 1, items: false },
      });
      expect(onImport).toHaveBeenCalledTimes(1);
      expect(onImport.mock.calls[0]![2]).toMatchObject({ levels: { vents: 1 }, parts: {} });
    });

    it("imports the rest when the hideout data fails, and says so", async () => {
      const { result, rerender, onImport } = renderHideout({ list: quests });
      await act(() => result.current.connect("tt-token"));
      rerender({ list: quests, stationsError: new Error("404") });
      expect(result.current.detail).toMatchObject({
        state: "synced",
        doneCount: 1,
        hideout: "failed",
      });
      expect(onImport.mock.calls[0]![2]).toBeNull();
    });
  });
});
