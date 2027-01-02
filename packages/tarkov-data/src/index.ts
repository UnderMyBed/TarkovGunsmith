// Client
export { createTarkovClient, TarkovApiError } from "./client.js";
export {
  createOfferCollector,
  createOfferResolver,
  barterCostRUB,
  offerPriceIds,
  priceOffers,
} from "./queries/shared/buy-for.js";
export type {
  BuyForEntry,
  Vendor,
  BuyForTrader,
  BuyForTask,
  OfferCollector,
  OfferPreset,
  OfferResolver,
  OfferSources,
  BarterCost,
  BarterCostInput,
  BarterCostItem,
  UnpricedOffer,
} from "./queries/shared/buy-for.js";
export * from "./prices/index.js";
export type { TarkovJsonClient, TranslatingClient } from "./client.js";
export { mergeTranslations } from "./translations.js";
export type { TranslatedDocument } from "./translations.js";

// Provider
export { TarkovDataProvider, useTarkovClient, useBuilderData } from "./provider.js";
export type { TarkovDataProviderProps } from "./provider.js";

// Queries (fetchers + schemas + types)
export { ammoListSchema, fetchAmmoList } from "./queries/ammoList.js";
export type { AmmoListItem } from "./queries/ammoList.js";
export { armorListSchema, fetchArmorList } from "./queries/armorList.js";
export type { ArmorListItem } from "./queries/armorList.js";
export { weaponSchema, fetchWeapon } from "./queries/weapon.js";
export type { Weapon } from "./queries/weapon.js";
export { weaponListSchema, isBuildableWeapon, WEAPON_CLASSES } from "./queries/weaponList.js";
export type { WeaponClass } from "./queries/weaponList.js";
export { barterSchema } from "./queries/barters.js";
export type { Barter, BarterItem } from "./queries/barters.js";
export type { WeaponListItem } from "./queries/weaponList.js";
export { partsById, isModLikePart } from "./queries/parts.js";
export type { AttachablePart, AttachablePartType, ModLikePart } from "./queries/parts.js";
export { conflictsWith } from "./conflicts.js";
export type { Conflict, ConflictContext, ConflictFields } from "./conflicts.js";
export { resolveBuild } from "./build-core/resolve.js";
export { toBuildPayload } from "./build-core/reducer.js";
export type { BuildContext, BuildMeta, BuildState } from "./build-core/reducer.js";
export { loadSavedBuild } from "./build-core/load.js";
export { planSwap } from "./build-core/swap.js";
export type { AsidePart, Swap, SwapPlan, SwapPlanned } from "./build-core/swap.js";
export { applyWorkbenchAction, planRefit, toTray, toWorkbench } from "./build-core/workbench.js";
export type { RefitPlan, Workbench, WorkbenchAction } from "./build-core/workbench.js";
export { canUndo, record, startHistory, undo, UNDO_STEPS } from "./build-core/history.js";
export type { History } from "./build-core/history.js";
export type {
  BuildConflict,
  OrphanReason,
  OrphanedAttachment,
  PlacedPart,
  ResolvedBuild,
} from "./build-core/resolve.js";

// Build schema
export {
  Build,
  BuildV1,
  BuildV2,
  BuildV3,
  BuildV4,
  BuildV5,
  BuildV6,
  PlayerProfile,
  DEFAULT_PROFILE,
  CURRENT_BUILD_VERSION,
} from "./build-schema.js";
export { ORPHANED_CAP } from "./build-schema.js";

// Build pair schema
export { BuildPair, BuildPairV1, CURRENT_PAIR_VERSION } from "./pair-schema.js";

// Hooks
export { useAmmoList } from "./hooks/useAmmoList.js";
export { useArmorList } from "./hooks/useArmorList.js";
export { useWeapon } from "./hooks/useWeapon.js";
export { useWeaponList } from "./hooks/useWeaponList.js";
export { useWeaponPresets } from "./hooks/useWeaponPresets.js";
export { usePartCatalog } from "./hooks/usePartCatalog.js";
export { useLivePrices } from "./hooks/useLivePrices.js";
export { useSaveBuild } from "./hooks/useSaveBuild.js";
export { useLoadBuild } from "./hooks/useLoadBuild.js";
export { useLoadPair } from "./hooks/useLoadPair.js";
export { useSavePair } from "./hooks/useSavePair.js";

// Builds API client
export {
  saveBuild,
  loadBuild,
  LoadBuildError,
  type LoadBuildErrorCode,
  type SaveBuildResponse,
} from "./buildsApi.js";

// Pairs API client
export {
  savePair,
  loadPair,
  LoadPairError,
  SavePairError,
  type LoadPairErrorCode,
  type SavePairResponse,
} from "./pairsApi.js";

// Ammo data (build-time game data)
export { AMMO_DATA_SCHEMA } from "./ammo-data/types.js";
export type {
  AmmoData,
  AmmoGun,
  AmmoLayer,
  AmmoPlate,
  AmmoRound,
  AmmoSource,
  AmmoVest,
} from "./ammo-data/types.js";
export { buildAmmoData, fetchAmmoDocuments } from "./ammo-data/generate.js";
export type { AmmoDocuments } from "./ammo-data/read.js";
export { AMMO_BUDGET, AMMO_FLOORS } from "./ammo-data/limits.js";
export { parseAmmoData } from "./ammo-data/load.js";
export { useAmmoData } from "./hooks/useAmmoData.js";

// Quest data (build-time game data)
export type {
  Quest,
  QuestData,
  QuestItems,
  QuestRewards,
  QuestStatus,
  QuestStep,
  QuestUnlock,
} from "./quest-data/types.js";
export { buildQuestData, fetchQuestDocuments } from "./quest-data/generate.js";
export { QUEST_BUDGET, QUEST_FLOORS } from "./quest-data/limits.js";
export { packQuestData } from "./quest-data/packed.js";
export { parseQuestData } from "./quest-data/load.js";
export { useQuestData } from "./hooks/useQuestData.js";

// Hideout data (build-time game data)
export type {
  HideoutCraft,
  HideoutData,
  HideoutItem,
  HideoutLevel,
  HideoutNeed,
  HideoutStation,
} from "./hideout-data/types.js";
export { FLEA_FEE_RATE, FLEA_LEVEL } from "./hideout-data/flea.js";
export { STATION } from "./hideout-data/stations.js";
export { buildHideoutData } from "./hideout-data/generate.js";
export { HIDEOUT_BUDGET, HIDEOUT_FLOORS } from "./hideout-data/limits.js";
export { packHideoutData } from "./hideout-data/packed.js";
export { parseHideoutData } from "./hideout-data/load.js";
export { useHideoutData } from "./hooks/useHideoutData.js";
export { useHideoutPrices } from "./hooks/useHideoutPrices.js";

// Map data (build-time game data)
export { GAME_MODES, MAP_DATA_SCHEMA } from "./map-data/types.js";
export type {
  ExitNote,
  GameMap,
  GameMode,
  MapBoss,
  MapData,
  MapDrawing,
  MapExit,
  MapLock,
  MapMode,
  MapSpot,
  MapTransit,
} from "./map-data/types.js";
export { buildMapData } from "./map-data/generate.js";
export { fetchMapDocuments, MODE_PATHS } from "./map-data/read.js";
export { DRAWINGS } from "./map-data/drawings.js";
export { MAP_BUDGET, MAP_FLOORS } from "./map-data/limits.js";
export { packMapData } from "./map-data/packed.js";
export { parseMapData } from "./map-data/load.js";
export { useMapData } from "./hooks/useMapData.js";

// Site data (counted from the files above)
export type { SiteData } from "./site-data/types.js";
export { buildSiteData } from "./site-data/generate.js";
export { parseSiteData } from "./site-data/load.js";
export { useSiteData } from "./hooks/useSiteData.js";

// Builder snapshot (build-time game data)
export { BUILDER_SNAPSHOT_SCHEMA } from "./snapshot/types.js";
export type {
  BuilderPrices,
  BuilderSnapshot,
  SnapshotPart,
  SnapshotPreset,
  SnapshotSource,
  SnapshotWeapon,
} from "./snapshot/types.js";
export { buildBuilderSnapshot, fetchSnapshotDocuments } from "./snapshot/generate.js";
export { SnapshotDriftError } from "./snapshot/records.js";
export type { SnapshotDocuments } from "./snapshot/records.js";
export { SNAPSHOT_BUDGET, UPSTREAM_FLOORS } from "./snapshot/limits.js";
export { packSnapshot, type PackedSnapshot } from "./snapshot/packed.js";
export {
  parseBuilderPrices,
  parseBuilderSnapshot,
  retrySnapshotLoad,
  SnapshotVersionError,
} from "./snapshot/load.js";
export {
  snapshotPart,
  snapshotPartsById,
  snapshotPartCatalog,
  snapshotPriceIds,
  snapshotSlotGraph,
  snapshotWeaponList,
  snapshotWeaponPresets,
  snapshotWeaponTree,
} from "./snapshot/views.js";
export type { PricedPreset } from "./snapshot/views.js";
export {
  createBuilderDataSource,
  memoryFetchedAtStore,
  staticBuilderDataSource,
} from "./snapshot/source.js";
export { requestPricesFromWorker } from "./snapshot/source.js";
export type {
  BuilderDataSource,
  BuilderDataSourceOptions,
  FetchedAtStore,
  PriceWorker,
} from "./snapshot/source.js";
export { buildPriceUnder, priceUnder, weaponPaths } from "./price-under.js";
export type {
  BuildPrice,
  BuildPriceInput,
  PresetContents,
  PricedPart,
  PriceGate,
  UnpricedPath,
  WeaponPath,
} from "./price-under.js";
export { useBuilderSnapshot } from "./hooks/useBuilderSnapshot.js";

// Weapon tree (slot-based compatibility)
export {
  buildSlotGraph,
  expandSlots,
  selectWeaponTree,
  slotAtPath,
  visibleSlots,
} from "./queries/slot-graph.js";
export type {
  WeaponTree,
  SlotNode,
  SlotDef,
  SlotGraph,
  SlotOwner,
  SlotCategory,
} from "./queries/slot-graph.js";
export { useWeaponTree } from "./hooks/useWeaponTree.js";

// Build migrations
export {
  migrateV1ToV2,
  migrateV2ToV3,
  migrateV3ToV4,
  migrateV4ToV5,
  migrateV5ToV6,
  upgradeLoadedBuild,
  legacyV1MigrationSlots,
} from "./build-migrations.js";
export type { SlotNodeForMigration } from "./build-migrations.js";

// Progression gating
export { compareText, itemAvailability, traderOfferGate } from "./item-availability.js";
export type {
  AvailabilityInput,
  ItemAvailability,
  TraderOfferGate,
  TraderPayment,
} from "./item-availability.js";
export { isProfileTrader, tradersSchema } from "./queries/traders.js";
export type { TraderListItem } from "./queries/traders.js";
export { tasksSchema } from "./queries/tasks.js";
export type { TaskListItem } from "./queries/tasks.js";
export { useTraders } from "./hooks/useTraders.js";
export { useTasks } from "./hooks/useTasks.js";
export { useGunsmith } from "./hooks/useGunsmith.js";
export { usePartKinds } from "./hooks/usePartKinds.js";
export type {
  GunsmithQuest,
  QuestBuild,
  QuestLimit,
  QuestPartType,
  QuestStat,
} from "./queries/gunsmith.js";
export {
  FLEA_UNLOCK_LEVEL,
  clearPlayerProfile,
  loyaltyProfile,
  readPlayerProfile,
  setPlayerProfile,
  usePlayerProfile,
} from "./hooks/usePlayerProfile.js";
export type { LoyaltyLevel, PlayerProfileState } from "./hooks/usePlayerProfile.js";

// Quest log
export { toQuestLog } from "./quest-log/log.js";
export { isQuestLogHeld, unreadableQuestLog } from "./quest-log/store.js";
export type { Faction, QuestLog } from "./quest-log/log.js";
export { readQuestProgress, setQuestProgress, useQuestProgress } from "./hooks/useQuestProgress.js";
export type { QuestProgress, QuestProgressState } from "./hooks/useQuestProgress.js";

// Hideout log
export { EMPTY_HIDEOUT_LOG, ITEM_COUNT_CAP, itemKey, toHideoutLog } from "./hideout-log/log.js";
export type { HideoutLog } from "./hideout-log/log.js";
export { isHideoutSeen, setHideoutSeen, unreadableHideoutLog } from "./hideout-log/store.js";
export { readHideoutLog, setHideoutLog, useHideoutLog } from "./hooks/useHideoutLog.js";
export type { HideoutLogState } from "./hooks/useHideoutLog.js";
export { lowerStation, possibleLevels, raiseStation, stationLevel } from "./hideout-log/levels.js";
export type { LevelChange } from "./hideout-log/levels.js";

// Presets
export { presetRecordSchema, selectWeaponPreset, selectWeaponPresets } from "./queries/presets.js";
export type {
  PresetFailure,
  PresetRecord,
  WeaponPreset,
  WeaponPresets,
} from "./queries/presets.js";
export { DEFAULT_MAX_NODES, placePreset } from "./preset-placement.js";
export type {
  PlacePresetInput,
  PresetPart,
  PresetPlacement,
  PresetPlacementFailure,
} from "./preset-placement.js";
export { presetAvailability } from "./preset-availability.js";

// Ballistics input adapters (upstream item shape -> @tarkov/ballistics shape)
export { adaptMod, adaptWeapon, mountedMagazine } from "./ballistic-adapters.js";
export type { MountedMagazine } from "./ballistic-adapters.js";

// TarkovTracker integration
export {
  fetchProgression,
  hasHideout,
  mapHideout,
  mapProgression,
  mergeHideout,
  mergeImport,
  RawProgressionSchema,
  TokenInvalidError,
  RateLimitedError,
  NetworkError,
  ShapeMismatchError,
} from "./tarkovtracker/index.js";
export type {
  ImportedHideout,
  ImportedProgress,
  ImportQuest,
  RawProgression,
  SyncCause,
} from "./tarkovtracker/index.js";
