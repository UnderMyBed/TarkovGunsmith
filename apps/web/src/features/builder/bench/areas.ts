import { type SlotNode } from "@tarkov/data";

/** The six areas of a gun its parts are grouped by, in board order. */
export const AREAS = ["Barrel", "Lights", "Handguard", "Sights", "Body", "Stock"] as const;
export type Area = (typeof AREAS)[number];

/** The last `nameId` of a slot path: what kind of slot it is. */
export function slotKind(path: string): string {
  return path.slice(path.lastIndexOf("/") + 1);
}

/** The path of the slot whose part this one sits on, or `null` on the gun itself. */
export function parentPath(path: string): string | null {
  const at = path.lastIndexOf("/");
  return at < 0 ? null : path.slice(0, at);
}

/**
 * The area a slot belongs to, by what it is rather than by what it sits on: a laser on the
 * handguard is a light, and the handguard inside a stock chassis is a handguard. Whatever sits on
 * a sight stays with the sights, and the rest of a stock stays with the stock.
 */
export function areaOf(path: string): Area {
  const kind = slotKind(path);
  if (kind.startsWith("mod_stock")) return "Stock";
  if (/barrel|gas_block|muzzle|launcher/.test(kind)) return "Barrel";
  if (/tactical|flashlight/.test(kind)) return "Lights";
  if (/scope|sight/.test(kind) || path.includes("mod_scope")) return "Sights";
  if (/handguard|foregrip|bipod/.test(kind)) return "Handguard";
  if (/pistol_?grip/.test(kind)) return "Body";
  if (path.startsWith("mod_stock")) return "Stock";
  return kind.includes("mount") ? "Handguard" : "Body";
}

const SLOT_NAMES: readonly (readonly [RegExp, string])[] = [
  [/^mod_reciever/, "Upper receiver"],
  [/^mod_sight_front/, "Front sight"],
  [/^mod_sight_rear/, "Rear sight"],
  [/^mod_scope/, "Sight"],
  [/^mod_barrel/, "Barrel"],
  [/^mod_muzzle/, "Muzzle"],
  [/^mod_gas_block/, "Gas block"],
  [/^mod_handguard/, "Handguard"],
  [/^mod_foregrip/, "Foregrip"],
  [/^mod_magazine/, "Magazine"],
  [/^mod_pistol_?grip/, "Pistol grip"],
  [/^mod_charge_001/, "Latch"],
  [/^mod_charge/, "Charging handle"],
  [/^mod_bipod/, "Bipod"],
  [/^mod_launcher/, "Launcher"],
  [/^mod_catch/, "Catch"],
  [/^mod_hammer/, "Hammer"],
  [/^mod_trigger/, "Trigger"],
  [/^mod_(tactical|flashlight)/, "Light or laser"],
  [/^mod_mount/, "Rail section"],
  [/^mod_stock/, "Stock"],
  [/^camora/, "Chamber"],
];

/** What a slot is called on the page. A sight slot on another sight can also take a mount. */
export function slotName(slot: Pick<SlotNode, "path" | "name">): string {
  const kind = slotKind(slot.path);
  if (kind.startsWith("mod_scope") && slotKind(parentPath(slot.path) ?? "").startsWith("mod_scope"))
    return "Sight or mount";
  return SLOT_NAMES.find(([pattern]) => pattern.test(kind))?.[1] ?? slot.name;
}

/**
 * What each slot is called, by path. Slots of one part that would read the same are numbered, so
 * three open rails on one handguard can be told apart.
 */
export function slotTitles(
  slots: readonly Pick<SlotNode, "path" | "name">[],
): ReadonlyMap<string, string> {
  const key = (s: Pick<SlotNode, "path" | "name">) => `${parentPath(s.path) ?? ""}|${slotName(s)}`;
  const same = new Map<string, number>();
  for (const s of slots) same.set(key(s), (same.get(key(s)) ?? 0) + 1);
  const seen = new Map<string, number>();
  return new Map(
    slots.map((s) => {
      const nth = (seen.get(key(s)) ?? 0) + 1;
      seen.set(key(s), nth);
      return [s.path, same.get(key(s)) === 1 ? slotName(s) : `${slotName(s)} ${nth}`];
    }),
  );
}

/** A slot's name inside a sentence: "Add light or laser". */
export function slotNoun(slot: Pick<SlotNode, "path" | "name">): string {
  return slotName(slot).toLowerCase();
}

/** Whether a slot is one a sight goes in, where a bare mount is no use on its own. */
export function takesSight(path: string): boolean {
  return /^mod_(scope|sight)/.test(slotKind(path));
}

/** How far a slot is indented on the board: how many of the parts it sits on share its area. */
export function indentOf(path: string): number {
  const area = areaOf(path);
  let depth = 0;
  for (let p = parentPath(path); p !== null && areaOf(p) === area; p = parentPath(p)) depth++;
  return Math.min(depth, 3);
}

/** "A", "A and B", "A, B and C". */
export function listNames(names: readonly string[]): string {
  if (names.length < 2) return names.join("");
  return `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`;
}
