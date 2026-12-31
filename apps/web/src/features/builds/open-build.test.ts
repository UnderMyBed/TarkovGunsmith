import { expect, it } from "vitest";
import type { BuilderSnapshot } from "@tarkov/data";
import { capturedBuilderData } from "../../test/captured-data.js";
import { M4A1, M4A1_24 } from "../../test/m4a1-24.js";
import { openBuild } from "./open-build.js";

const GRIP = "mod_pistol_grip";

it("keeps locks and set-aside parts that still mean something, and drops the rest", async () => {
  const { snapshot }: { snapshot: BuilderSnapshot } = await capturedBuilderData();
  const grip = M4A1_24[GRIP]!;
  const opened = openBuild(
    {
      updatedAt: 1,
      build: {
        version: 6,
        weaponId: M4A1,
        attachments: { ...M4A1_24, mod_nowhere: "gone" },
        orphaned: [],
        createdAt: "2026-12-30T00:00:00.000Z",
      },
      locked: [GRIP, "mod_nowhere"],
      aside: [
        { path: GRIP, itemId: grip, under: { mod_a: grip, mod_b: "gone" } },
        { path: GRIP, itemId: "gone", under: {} },
      ],
      bought: null,
    },
    snapshot,
  );
  expect(opened.build.attachments).toEqual(M4A1_24);
  expect(opened.build.orphaned).toEqual(["gone"]);
  expect(opened.locked).toEqual([GRIP]);
  expect(opened.aside).toEqual([{ path: GRIP, itemId: grip, under: { mod_a: grip } }]);
});
