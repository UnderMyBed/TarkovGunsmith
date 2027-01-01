import type { AmmoData } from "@tarkov/data";
import { cn } from "@tarkov/ui";
import { compareText } from "./access.js";
import { materialName } from "./ammo-text.js";
import { withVest, type Armor } from "./armor.js";
import { SELECT } from "./select.js";

const LABEL = "grid min-w-0 gap-[5px] text-13 text-[var(--color-muted-foreground)] max-sm:w-full";

/** Which vest the target wears, and the plate in front of it. */
export function ArmorPicker({
  armor,
  data,
  onChange,
}: {
  armor: Armor;
  data: AmmoData;
  onChange: (armor: Armor) => void;
}) {
  const vests = [...data.vests].sort(
    (a, b) =>
      compareText(a.shortName, b.shortName) ||
      (a.soft?.armorClass ?? 0) - (b.soft?.armorClass ?? 0),
  );
  const vest = data.vests.find((v) => v.id === armor.vestId);
  const plates = data.plates
    .filter((p) => vest?.plates.includes(p.id))
    .sort(
      (a, b) =>
        a.layer.armorClass - b.layer.armorClass || a.shortName.localeCompare(b.shortName, "en"),
    );
  return (
    <div className="flex flex-wrap gap-3">
      <label className={LABEL}>
        Vest
        <select
          value={armor.vestId}
          onChange={(e) => onChange(withVest(armor, e.target.value, data))}
          className={cn(SELECT, "text-13 max-sm:w-full")}
        >
          {vests.map((v) => (
            <option key={v.id} value={v.id}>
              {v.shortName}
              {v.soft ? `, class ${v.soft.armorClass} vest` : ", plate only"}
            </option>
          ))}
        </select>
      </label>
      {plates.length > 0 && (
        <label className={LABEL}>
          Front plate
          <select
            value={armor.plateId ?? ""}
            onChange={(e) => onChange({ ...armor, plateId: e.target.value || null })}
            className={cn(SELECT, "text-13 max-sm:w-full")}
          >
            {vest?.soft && <option value="">No plate</option>}
            {plates.map(({ id, shortName, layer }) => (
              <option key={id} value={id}>
                {shortName}, class {layer.armorClass} {materialName(layer.material)},{" "}
                {Math.round(layer.durability)} durability
              </option>
            ))}
          </select>
        </label>
      )}
    </div>
  );
}
