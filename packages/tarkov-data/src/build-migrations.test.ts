import { describe, expect, it } from "vitest";
import { fixtureWeaponTree } from "./__test-utils__/fixture-snapshot.js";
import {
  migrateV1ToV2,
  migrateV2ToV3,
  migrateV3ToV4,
  migrateV4ToV5,
  migrateV5ToV6,
  upgradeLoadedBuild,
  legacyV1MigrationSlots,
  type SlotNodeForMigration,
} from "./build-migrations.js";
import { fixtureClient } from "./__fixtures__/client.js";
import type { ItemsDocument } from "./queries/documents.js";
import { tinyTree } from "./__test-utils__/tiny-tree.js";
import {
  Build,
  CURRENT_BUILD_VERSION,
  type BuildV1,
  type BuildV2,
  type BuildV3,
} from "./build-schema.js";

const v1: BuildV1 = {
  version: 1,
  weaponId: "w1",
  modIds: ["mod-scope-a", "mod-muzzle-a", "mod-unknown"],
  createdAt: "2026-04-20T12:00:00.000Z",
};

function leaf(nameId: string, allowedIds: string[]): SlotNodeForMigration {
  return {
    nameId,
    path: nameId,
    allowedItemIds: new Set(allowedIds),
    children: [],
  };
}

describe("migrateV1ToV2", () => {
  it("places every mod cleanly when the tree unambiguously accepts them", () => {
    const tree = [leaf("mod_scope", ["mod-scope-a"]), leaf("mod_muzzle", ["mod-muzzle-a"])];
    const v2 = migrateV1ToV2(v1, tree);
    expect(v2.version).toBe(2);
    expect(v2.weaponId).toBe("w1");
    expect(v2.attachments).toEqual({
      mod_scope: "mod-scope-a",
      mod_muzzle: "mod-muzzle-a",
    });
    expect(v2.orphaned).toEqual(["mod-unknown"]);
    expect(v2.createdAt).toBe(v1.createdAt);
  });

  it("places a mod in the first accepting slot when multiple match", () => {
    const tree = [leaf("mod_muzzle", ["mod-muzzle-a"]), leaf("mod_muzzle_alt", ["mod-muzzle-a"])];
    const v2 = migrateV1ToV2({ ...v1, modIds: ["mod-muzzle-a"] }, tree);
    expect(v2.attachments).toEqual({ mod_muzzle: "mod-muzzle-a" });
    expect(v2.orphaned).toEqual([]);
  });

  it("puts all mods in orphaned when the tree is empty", () => {
    const v2 = migrateV1ToV2(v1, []);
    expect(v2.attachments).toEqual({});
    expect(v2.orphaned).toEqual(["mod-scope-a", "mod-muzzle-a", "mod-unknown"]);
  });

  it("walks into children when parent slot doesn't match", () => {
    const tree: SlotNodeForMigration[] = [
      {
        nameId: "mod_mount",
        path: "mod_mount",
        allowedItemIds: new Set(),
        children: [
          {
            nameId: "mod_scope",
            path: "mod_mount/mod_scope",
            allowedItemIds: new Set(["mod-scope-a"]),
            children: [],
          },
        ],
      },
    ];
    const v2 = migrateV1ToV2({ ...v1, modIds: ["mod-scope-a"] }, tree);
    expect(v2.attachments).toEqual({ "mod_mount/mod_scope": "mod-scope-a" });
    expect(v2.orphaned).toEqual([]);
  });

  it("fits a repeated mod id in the next free slot that allows it, and orphans it once when none is left", () => {
    const tree = [leaf("mod_tactical", ["mod-a"]), leaf("mod_tactical_001", ["mod-a"])];
    const v2 = migrateV1ToV2({ ...v1, modIds: ["mod-a", "mod-a", "mod-a", "mod-a"] }, tree);
    expect(v2.attachments).toEqual({ mod_tactical: "mod-a", mod_tactical_001: "mod-a" });
    expect(v2.orphaned).toEqual(["mod-a"]);
  });

  it("never overwrites a placed mod: a later mod for a taken slot takes the next free one or is orphaned", () => {
    const tree = [
      leaf("mod_scope", ["scope-a", "scope-b", "mount-b"]),
      leaf("mod_mount", ["mount-b"]),
    ];
    const v2 = migrateV1ToV2({ ...v1, modIds: ["scope-a", "mount-b", "scope-b"] }, tree);
    expect(v2.attachments).toEqual({ mod_scope: "scope-a", mod_mount: "mount-b" });
    expect(v2.orphaned).toEqual(["scope-b"]);
  });

  it("keeps every mod it cannot place, past 64 too: nothing is dropped", () => {
    const manyModIds = Array.from({ length: 200 }, (_, i) => `mod-${i}`);
    const v2 = migrateV1ToV2({ ...v1, modIds: manyModIds }, []);
    expect(v2.orphaned).toEqual(manyModIds);
  });
});

describe("migrateV2ToV3", () => {
  it("bumps version and preserves all fields", () => {
    const v2: BuildV2 = {
      version: 2,
      weaponId: "w",
      attachments: { s: "m" },
      orphaned: [],
      createdAt: "2026-04-20T00:00:00.000Z",
    };
    const v3 = migrateV2ToV3(v2);
    expect(v3.version).toBe(3);
    expect(v3.weaponId).toBe("w");
    expect(v3.attachments).toEqual({ s: "m" });
    expect(v3.orphaned).toEqual([]);
    expect(v3.profileSnapshot).toBeUndefined();
  });
});

describe("migrateV3ToV4", () => {
  it("bumps version and preserves all fields", () => {
    const v3: BuildV3 = {
      version: 3,
      weaponId: "w",
      attachments: { s: "m" },
      orphaned: [],
      createdAt: "2026-04-20T00:00:00.000Z",
    };
    const v4 = migrateV3ToV4(v3);
    expect(v4.version).toBe(4);
    expect(v4.weaponId).toBe("w");
    expect(v4.attachments).toEqual({ s: "m" });
    expect(v4.name).toBeUndefined();
    expect(v4.description).toBeUndefined();
  });
});

describe("migrateV4ToV5", () => {
  const baseV4 = {
    version: 4 as const,
    weaponId: "w1",
    attachments: {},
    orphaned: [],
    createdAt: new Date(0).toISOString(),
  };

  const withQuests = (completedQuests: string[]) => ({
    ...baseV4,
    profileSnapshot: {
      mode: "advanced" as const,
      traders: {
        prapor: 1,
        therapist: 1,
        skier: 1,
        peacekeeper: 1,
        mechanic: 1,
        ragman: 1,
        jaeger: 1,
      },
      flea: false,
      level: 1,
      completedQuests,
    },
  });

  it("remaps a retired gunsmith-part-N name", () => {
    const v5 = migrateV4ToV5(withQuests(["gunsmith-part-3"]));
    expect(v5.profileSnapshot?.completedQuests).toEqual(["gunsmith-master-part-3"]);
  });

  it("remaps part-10 without colliding with part-1", () => {
    const v5 = migrateV4ToV5(withQuests(["gunsmith-part-10", "gunsmith-part-1"]));
    expect(v5.profileSnapshot?.completedQuests).toEqual([
      "gunsmith-master-part-10",
      "gunsmith-master-part-1",
    ]);
  });

  it("leaves already-current names alone", () => {
    const v5 = migrateV4ToV5(withQuests(["gunsmith-m4a1", "setup"]));
    expect(v5.profileSnapshot?.completedQuests).toEqual(["gunsmith-m4a1", "setup"]);
  });

  it("preserves unrecognised names rather than dropping them", () => {
    const v5 = migrateV4ToV5(withQuests(["some-future-quest"]));
    expect(v5.profileSnapshot?.completedQuests).toEqual(["some-future-quest"]);
  });

  it("handles a build with no profile snapshot", () => {
    const v5 = migrateV4ToV5(baseV4);
    expect(v5.version).toBe(5);
    expect(v5.profileSnapshot).toBeUndefined();
  });

  it("handles a snapshot with no completed quests", () => {
    const v5 = migrateV4ToV5({
      ...baseV4,
      profileSnapshot: {
        mode: "basic" as const,
        traders: {
          prapor: 1,
          therapist: 1,
          skier: 1,
          peacekeeper: 1,
          mechanic: 1,
          ragman: 1,
          jaeger: 1,
        },
        flea: false,
        level: 1,
      },
    });
    expect(v5.profileSnapshot?.completedQuests).toBeUndefined();
  });

  it("sets version 5", () => {
    expect(migrateV4ToV5(baseV4).version).toBe(5);
  });
});

describe("migrateV5ToV6", () => {
  const profile = {
    mode: "advanced" as const,
    traders: {
      prapor: 4,
      therapist: 3,
      skier: 2,
      peacekeeper: 4,
      mechanic: 3,
      ragman: 2,
      jaeger: 1,
    },
    flea: true,
    level: 1,
    completedQuests: ["gunsmith-master-part-1", "setup"],
  };

  const baseV5 = {
    version: 5 as const,
    weaponId: "w1",
    attachments: { mod_muzzle: "m1" },
    orphaned: ["o1"],
    createdAt: "2026-04-20T00:00:00.000Z",
    name: "RECOIL KING",
    description: "budget",
    profileSnapshot: profile,
  };

  it("sets version 6", () => {
    expect(migrateV5ToV6(baseV5).version).toBe(6);
  });

  it("preserves every field, profileSnapshot included", () => {
    const v6 = migrateV5ToV6(baseV5);
    expect(v6).toEqual({ ...baseV5, version: 6 });
    expect(v6.profileSnapshot).toEqual(profile);
    expect(v6.profileSnapshot?.completedQuests).toEqual(["gunsmith-master-part-1", "setup"]);
  });

  it("handles a build with no profile snapshot", () => {
    const { profileSnapshot: _drop, ...noSnapshot } = baseV5;
    const v6 = migrateV5ToV6(noSnapshot);
    expect(v6.version).toBe(6);
    expect(v6.profileSnapshot).toBeUndefined();
  });

  // It cannot distinguish "author never had a level" from "author chose 1", because
  // Build.safeParse already injected the default before this ran. It must not try.
  it("leaves an explicit level untouched", () => {
    const v6 = migrateV5ToV6({
      ...baseV5,
      profileSnapshot: { ...profile, level: 37 },
    });
    expect(v6.profileSnapshot?.level).toBe(37);
  });
});

describe("upgradeLoadedBuild", () => {
  const shared = {
    weaponId: "w1",
    attachments: { mod_muzzle: "m1" },
    orphaned: [],
    createdAt: "2026-04-20T00:00:00.000Z",
  };

  it("carries a v3 build all the way to the current version", () => {
    const v3 = Build.parse({ ...shared, version: 3 });
    const out = upgradeLoadedBuild(v3);
    expect(out.version).toBe(CURRENT_BUILD_VERSION);
    expect(out.version).toBe(6);
    if (out.version === 6) {
      expect(out.weaponId).toBe("w1");
      expect(out.attachments).toEqual({ mod_muzzle: "m1" });
    }
  });

  // v3 → v6 must still run the v4→v5 quest rename, or those unlocks vanish silently.
  it("applies the gunsmith quest rename on the way from v3 to v6", () => {
    const v3 = Build.parse({
      ...shared,
      version: 3,
      profileSnapshot: {
        mode: "advanced",
        traders: {
          prapor: 1,
          therapist: 1,
          skier: 1,
          peacekeeper: 1,
          mechanic: 1,
          ragman: 1,
          jaeger: 1,
        },
        flea: false,
        completedQuests: ["gunsmith-part-4"],
      },
    });
    const out = upgradeLoadedBuild(v3);
    expect(out.version).toBe(6);
    if (out.version === 6) {
      expect(out.profileSnapshot?.completedQuests).toEqual(["gunsmith-master-part-4"]);
      expect(out.profileSnapshot?.level).toBe(1);
    }
  });

  it("carries a v4 build to the current version", () => {
    const v4 = Build.parse({ ...shared, version: 4, name: "Meta M4" });
    const out = upgradeLoadedBuild(v4);
    expect(out.version).toBe(6);
    if (out.version === 6) expect(out.name).toBe("Meta M4");
  });

  it("carries a v5 build to the current version", () => {
    const v5 = Build.parse({ ...shared, version: 5, description: "budget" });
    const out = upgradeLoadedBuild(v5);
    expect(out.version).toBe(6);
    if (out.version === 6) expect(out.description).toBe("budget");
  });

  it("passes a v6 build through untouched", () => {
    const v6 = Build.parse({ ...shared, version: 6 });
    expect(upgradeLoadedBuild(v6)).toEqual(v6);
  });

  // v1/v2 need the weapon's slot tree to place attachments, which no transport has.
  // /builder finishes the job once the tree loads.
  it("leaves v1 and v2 alone — they need the slot tree", () => {
    const v1 = Build.parse({
      version: 1,
      weaponId: "w1",
      modIds: ["m1"],
      createdAt: shared.createdAt,
    });
    expect(upgradeLoadedBuild(v1).version).toBe(1);

    const v2 = Build.parse({ ...shared, version: 2 });
    expect(upgradeLoadedBuild(v2).version).toBe(2);
  });
});

/**
 * Placements for a v1 build listing every item in the fixture, sorted by id, on the legacy tree
 * (depth 3, recursing only into WeaponMod children, as the pre-#214 tree did). Each id takes
 * the first free slot that allows it; every id the tree cannot place is an orphan, so placed
 * plus orphaned is every id. The counts track the fixture: when it grows, re-derive them from
 * `migrateV1ToV2` over it.
 */
const LEGACY_V1_PLACEMENTS = [
  {
    weaponId: "5447a9cd4bdc2dbd208b4567",
    orphanedCount: 84,
    attachments: {
      "mod_reciever/mod_handguard/mod_tactical001": "544909bb4bdc2d6f028b4577",
      "mod_reciever/mod_scope": "544a3a774bdc2d3a388b4567",
      mod_magazine: "55802d5f4bdc2dac148b458e",
      mod_pistol_grip: "55802f5d4bdc2dac148b458f",
      mod_reciever: "55d355e64bdc2d962f8b4569",
      "mod_reciever/mod_barrel": "55d35ee94bdc2d61338b4568",
      mod_charge: "55d44fd14bdc2d962f8b456e",
      "mod_stock/mod_stock_000": "55d4ae6c4bdc2d8b2f8b456e",
      "mod_reciever/mod_handguard": "55f84c3c4bdc2d5f408b4576",
      "mod_reciever/mod_handguard/mod_tactical": "5649a2464bdc2d91118b45a8",
      mod_stock: "5649be884bdc2d79388b4577",
      "mod_stock/mod_stock_000/mod_stock": "58d2912286f7744e27117493",
      "mod_reciever/mod_scope/mod_scope": "58d399e486f77442e0016fe7",
      "mod_stock/mod_stock": "5a33cae9c4a28232980eb086",
      "mod_reciever/mod_handguard/mod_tactical002": "5a7b483fe899ef0016170d15",
      "mod_reciever/mod_sight_rear": "5ae30bad5acfc400185c2dc4",
      "mod_reciever/mod_handguard/mod_handguard": "637f57a68d137b27f70c4968",
      mod_charge_001: "675307301f7c19a9780f2668",
      "mod_stock/mod_stock_003": "6984b82c5aab442620032fe8",
    },
  },
  {
    weaponId: "5448bd6b4bdc2dfc2f8b4569",
    orphanedCount: 97,
    attachments: {
      mod_magazine: "5448c12b4bdc2d02308b456f",
      "mod_pistolgrip/mod_tactical/mod_scope": "58d39d3d86f77445bb794ae7",
      "mod_pistolgrip/mod_tactical": "5a7b483fe899ef0016170d15",
      mod_pistolgrip: "6374a7e7417239a7bf00f042",
      mod_reciever: "6374a822e629013b9c0645c8",
      "mod_reciever/mod_sight_rear": "63c6adcfb4ba094317063742",
    },
  },
];

/** Captured after the placements above were pinned: the 24-part M4A1 and what its offers need. */
const CAPTURED_LATER = new Set([
  "56def37dd2720bec348b456a",
  "57adff4f24597737f373b6e6",
  "57ae0171245977343c27bfcf",
  "57dbb57e2459774673234890",
  "5947e98b86f774778f1448bc",
  "595cf16b86f77427440c32e2",
  "59bfe68886f7746004266202",
  "59bffbb386f77435b379b9c2",
  "59bffc1f86f77435b128b872",
  "59c1383d86f774290a37e0ca",
  "59db3a1d86f77429e05b4e92",
  "59e0bdb186f774156f04ce82",
  "59e0be5d86f7742d48765bd2",
  "59e0bed186f774156f04ce84",
  "59e6920f86f77411d82aa167",
  "59f8a37386f7747af3328f06",
  "5a1eaa87fcdbcb001865f75e",
  "5a1ead28fcdbcb001912fa9f",
  "5a32808386f774764a3226d9",
  "5bc09a18d4351e003562b68e",
  "5bc09a30d4351e00367fb7c8",
  "5c06779c86f77426e00dd782",
  "5c06782b86f77426df5407d2",
  "62a09cb7a04c0c5c6e0a84f8",
  "699f0b877c23862b4b0ee19c",
  "544a5caa4bdc2d1a388b4568",
  "5656d7c34bdc2d9d198b4587",
  "573475fb24597737fb1379e1",
  "5751496424597720a27126da",
  "58820d1224597753c90aeb13",
  "590c31c586f774245e3141b2",
  "590c5a7286f7747884343aea",
  "590c5bbd86f774785762df04",
  "590c5c9f86f77477c91c36e7",
  "59e0d99486f7744a32234762",
  "59e4cf5286f7741778269d8a",
  "59e4d24686f7741776641ac7",
  "59e4d3d286f774176a36250a",
  "59e68f6f86f7746c9f75e846",
  "59e6906286f7746c9f75e847",
  "59e690b686f7746c9f75e848",
  "59e6918f86f7746c9f75e849",
  "59e6927d86f77411da468256",
  "5c0d591486f7744c505b416f",
  "5c0d5ae286f7741e46554302",
  "5d1b313086f77425227d1678",
  "5d6e6772a4b936088465b17c",
  "5d6e67fba4b9361bc73bc779",
  "5d6e6806a4b936088465b17e",
  "5d6e6869a4b9361c140bcfde",
  "5d6e6891a4b9361bd473feea",
  "5d6e689ca4b9361bc8618956",
  "5d6e68a8a4b9360b6c0d54e2",
  "5d6e68b3a4b9361bca7e50b5",
  "5d6e68c4a4b9361b93413f79",
  "5d6e68d1a4b93622fe60e845",
  "5d6e68dea4b9361bcc29e659",
  "5d6e68e6a4b9361c140bcfe0",
  "5d6e6911a4b9361bd5780d52",
  "5d6fc78386f77449d825f9dc",
  "5d6fc87386f77449db3db94e",
  "5ede475b549eed7c6d5c18fb",
  "5fd4c474dd870108a754b241",
  "60194943740c5d77f6705eea",
  "601949593ae8f707c4608daa",
  "601aa3d2b2bcb34913271e6d",
  "62389be94d5d474bf712e709",
  "62a09d79de7ac81993580530",
  "64afc71497cf3a403c01ff38",
  "64afdcb83efdfea28601d041",
  "64b7af434b75259c590fa893",
  "64b7af5a8532cf95ee0a0dbd",
  "64b7af734b75259c590fa895",
  "64b8ee384b75259c590fa89b",
  "65573fa5655447403702a816",
  "655746010177119f4a097ff7",
  "656f9d5900d62bcd2e02407c",
  "656f9fa0498d1b7e3e071d98",
  "656fa0fb498d1b7e3e071d9c",
  "656fa25e94b480b8a500c0e0",
  "656fa53d94b480b8a500c0e4",
  "656fa61e94b480b8a500c0e8",
  "656fa76500d62bcd2e024080",
  "656fa8d700d62bcd2e024084",
  "656fa99800d62bcd2e024088",
  "656fac30c6baea13cd07e10c",
  "656fad8c498d1b7e3e071da0",
  "656fae5f7c2d57afe200c0d7",
  "656faf0ca0dce000a2020f77",
  "656fafe3498d1b7e3e071da4",
  "656fb0bd7c2d57afe200c0dc",
  "656fb21fa0dce000a2020f7c",
  "67c540c3d0538d12ec036c08",
  "6943c85be2f21398e70378cc",
  // Parts that quests name.
  "544a378f4bdc2d30388b4567",
  "5aaa5dfee5b5b000140293d3",
  "5b057b4f5acfc4771e1bd3e9",
  "5c6d42cb2e2216000e69d7d1",
  "5c793fb92e221644f31bfb64",
  "5d025cc1d7ad1a53845279ef",
  "5dfe6104585a0c3e995c7b82",
  "6357c98711fb55120211f7e1",
  "655df24fdf80b12750626d0a",
]);

describe("legacyV1MigrationSlots", () => {
  it.each(LEGACY_V1_PLACEMENTS)(
    "places v1 mods on $weaponId on the legacy tree, losing none",
    async ({ weaponId, attachments, orphanedCount }) => {
      const client = fixtureClient();
      const doc = await client.fetchResource<ItemsDocument>("items");
      const tree = await fixtureWeaponTree(client, weaponId);
      const modIds = Object.keys(doc.items)
        // An item only a quest names is captured without `properties`.
        .filter((id) => !CAPTURED_LATER.has(id) && "properties" in (doc.items[id] as object))
        .sort();
      const v2 = migrateV1ToV2(
        {
          version: 1,
          weaponId,
          modIds,
          createdAt: "2024-01-01T00:00:00.000Z",
        },
        legacyV1MigrationSlots(tree),
      );
      expect(v2.attachments).toEqual(attachments);
      expect(v2.orphaned).toHaveLength(orphanedCount);
      const kept = new Set([...Object.values(v2.attachments), ...v2.orphaned]);
      expect(modIds.filter((id) => !kept.has(id))).toEqual([]);
    },
  );
});

describe("legacyV1MigrationSlots depth", () => {
  it("stops at three levels, as the old tree did", () => {
    const tree = tinyTree("w", [
      {
        nameId: "l1",
        items: [
          [
            "a",
            [
              {
                nameId: "l2",
                items: [
                  ["b", [{ nameId: "l3", items: [["c", [{ nameId: "l4", items: ["d"] }]]] }]],
                ],
              },
            ],
          ],
        ],
      },
    ]);
    const [l1] = legacyV1MigrationSlots(tree);
    const l3 = l1?.children[0]?.children[0];
    expect(l3?.path).toBe("l1/l2/l3");
    expect(l3?.children).toEqual([]);
  });
});
