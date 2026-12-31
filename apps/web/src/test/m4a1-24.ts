import type { PlayerProfile } from "@tarkov/data";

/** The mockups' player: level 26, every trader at LL2, flea open. */
export const LL2_PROFILE: PlayerProfile = {
  mode: "basic",
  level: 26,
  flea: true,
  traders: {
    prapor: 2,
    therapist: 2,
    skier: 2,
    peacekeeper: 2,
    mechanic: 2,
    ragman: 2,
    jaeger: 2,
  },
};

/** The gun of {@link M4A1_24}. */
export const M4A1 = "5447a9cd4bdc2dbd208b4567";
/** The preset {@link M4A1_24} starts from. */
export const M4A1_2K17 = "5a32808386f774764a3226d9";

/**
 * A 24-part M4A1, the build the page is designed against: the 2k17 NY preset with flip-up sights
 * and a second optic. Every part is in the committed captures.
 */
export const M4A1_24: Readonly<Record<string, string>> = {
  mod_pistol_grip: "59db3a1d86f77429e05b4e92", // GRAL-S
  mod_magazine: "59c1383d86f774290a37e0ca", // PMAG D60
  mod_reciever: "59bfe68886f7746004266202", // MUR-1S
  "mod_reciever/mod_scope": "57adff4f24597737f373b6e6", // BRAVO4
  "mod_reciever/mod_scope/mod_scope": "58d39d3d86f77445bb794ae7", // AMM
  "mod_reciever/mod_scope/mod_scope/mod_scope": "58d399e486f77442e0016fe7", // T-1
  "mod_reciever/mod_barrel": "55d35ee94bdc2d61338b4568", // AR-15 10.3"
  "mod_reciever/mod_barrel/mod_muzzle": "59bffc1f86f77435b128b872", // DT Hybrid
  "mod_reciever/mod_barrel/mod_muzzle/mod_muzzle": "59bffbb386f77435b379b9c2", // Hybrid 46
  "mod_reciever/mod_barrel/mod_gas_block": "56eabcd4d2720b66698b4574", // MK12
  "mod_reciever/mod_handguard": "595cf16b86f77427440c32e2", // LVOA-S
  "mod_reciever/mod_handguard/mod_scope": "5649a2464bdc2d91118b45a8", // MPR45
  "mod_reciever/mod_handguard/mod_tactical": "544909bb4bdc2d6f028b4577", // AN/PEQ-15
  "mod_reciever/mod_handguard/mod_mount_000": "59e0bed186f774156f04ce84", // CASV 6"
  "mod_reciever/mod_handguard/mod_mount_000/mod_foregrip": "59f8a37386f7747af3328f06", // Shift
  "mod_reciever/mod_handguard/mod_mount_002": "59e0bdb186f774156f04ce82", // CASV 2"
  "mod_reciever/mod_handguard/mod_mount_002/mod_tactical": "56def37dd2720bec348b456a", // X400U
  "mod_reciever/mod_handguard/mod_mount_003": "59e0be5d86f7742d48765bd2", // CASV 4"
  "mod_reciever/mod_handguard/mod_mount_004": "59e0be5d86f7742d48765bd2", // CASV 4"
  mod_stock: "5947e98b86f774778f1448bc", // UBR GEN2
  mod_charge: "56ea7165d2720b6e518b4583", // BOTL
  "mod_reciever/mod_sight_rear": "5bc09a18d4351e003562b68e", // MBUS RS
  "mod_reciever/mod_handguard/mod_sight_front": "5bc09a30d4351e00367fb7c8", // MBUS FS
  "mod_reciever/mod_handguard/mod_scope/mod_scope": "57ae0171245977343c27bfcf", // PK-06
};
