import { useEffect, useMemo, useState } from "react";
import {
  useBuilderData,
  usePlayerProfile,
  type AmmoData,
  type BuilderDataSource,
} from "@tarkov/data";
import { useMediaQuery } from "../builder/use-narrow-layout.js";
import { caliberName } from "../builds/calibers.js";
import { useSavedBuilds } from "../builds/saved-builds.js";
import { armorClassOf, armorPreset, targetOf, type Armor, type ArmorClass } from "./armor.js";
import { evaluateRounds, isExplosive } from "./evaluate.js";
import { buildGuns, gunChips } from "./guns.js";
import { bestBuy, betterRounds, workToward } from "./recommend.js";
import { searchRounds } from "./search.js";
import { sortRounds, type RoundSort } from "./sort.js";

/** In place of a caliber: every round. */
export const ALL_CALIBERS = "all";
const FIRST_CALIBER = "Caliber556x45NATO";
/** More rounds than this are cut to the first {@link FIRST_ROWS}, until asked for. */
const LONG_LIST = 60;
const FIRST_ROWS = 50;
/** Below Tailwind's `xl`: a round's details open under its row instead of beside the table. */
const INLINE_DETAILS_QUERY = "not all and (min-width: 80rem)";

const byName = new Intl.Collator("en", { numeric: true });

interface Picked {
  readonly caliber: string;
  readonly gunId: string | null;
}

/** What the player set on the page. */
interface Choices {
  /** `null` until they pick: the page then opens on the gun of their last changed build. */
  readonly picked: Picked | null;
  readonly armor: Armor | null;
  readonly condition: number;
  readonly sort: RoundSort;
  readonly onlyBuyable: boolean;
}

/** Kept for the visit, which the data source lasts for, so that other pages can be looked at. */
const kept = new WeakMap<BuilderDataSource, Choices>();

/**
 * What the page is asked, and everything it answers with. `linked` is the caliber its address
 * names: it is shown over whatever was kept, unless the data has no such caliber.
 */
export function useAmmoBoard(data: AmmoData, linked?: string) {
  const { gate, hasProfile } = usePlayerProfile();
  const { builds } = useSavedBuilds();
  const inline = useMediaQuery(INLINE_DETAILS_QUERY);

  const visit = useBuilderData();
  const [choices, setChoices] = useState<Choices>(
    () =>
      kept.get(visit) ?? {
        picked: null,
        armor: armorPreset(4, data),
        condition: 1,
        sort: "kill",
        onlyBuyable: false,
      },
  );
  useEffect(() => void kept.set(visit, choices), [visit, choices]);
  const choose = (change: Partial<Choices>) => setChoices((now) => ({ ...now, ...change }));
  const { armor, condition, sort, onlyBuyable } = choices;
  const [search, setSearch] = useState("");
  const [selected, setSelected] = useState<string | null>(null);
  const [limit, setLimit] = useState(FIRST_ROWS);

  const calibers = useMemo(
    () =>
      [...new Set(data.rounds.map((r) => r.caliber))]
        .map((id) => ({ id, name: caliberName(id) }))
        .sort((a, b) => byName.compare(a.name, b.name)),
    [data],
  );
  const { chips, guns } = useMemo(() => {
    const fed = new Set(calibers.map((c) => c.id));
    const known = { guns: data.guns.filter((gun) => fed.has(gun.caliber)) };
    return { chips: gunChips(builds, known), guns: [...known.guns, ...buildGuns(builds, known)] };
  }, [builds, calibers, data]);

  const query = search.trim();
  // Chosen once: a build saved in another tab must not change what is being read.
  const [first] = useState<Picked>(() => chips[0] ?? { caliber: FIRST_CALIBER, gunId: null });
  const { caliber, gunId } = choices.picked ?? first;
  const chip = chips.find((c) => c.gunId === gunId) ?? chips.find((c) => c.caliber === caliber);

  // The slow part. It does not depend on the search, the sort or the caliber.
  const rows = useMemo(
    () => evaluateRounds(data.rounds, targetOf(armor, data, condition), gate),
    [data, armor, condition, gate],
  );
  const { answer, explosives } = useMemo(() => {
    const none = { answer: null, explosives: null };
    if (query !== "" || caliber === ALL_CALIBERS) return none;
    const own = rows.filter((row) => row.round.caliber === caliber);
    const best = bestBuy(own);
    const steps = workToward(own);
    // Grenades are not judged by hits, so a caliber of them has no best round.
    if (best === null && steps.length === 0 && own.some((r) => isExplosive(r.round))) {
      const isAll = own.every((r) => isExplosive(r.round));
      return { ...none, explosives: isAll ? ("all" as const) : ("most" as const) };
    }
    return { answer: { best, steps, better: betterRounds(own) }, explosives: null };
  }, [rows, caliber, query]);
  const { list, hidden } = useMemo(() => {
    const found = query === "" ? null : new Set(searchRounds(data.rounds, query, guns));
    const all = rows.filter(({ round }) =>
      found === null ? caliber === ALL_CALIBERS || round.caliber === caliber : found.has(round),
    );
    const kept = onlyBuyable ? all.filter((row) => row.access.status === "buyable") : all;
    return { list: sortRounds(kept, sort), hidden: all.length - kept.length };
  }, [data, rows, guns, caliber, query, onlyBuyable, sort]);

  const fallback = inline ? undefined : (list.find((r) => r === answer?.best) ?? list[0]);
  const open = list.find((row) => row.round.id === selected) ?? fallback ?? null;
  // An open round is never in the part left out.
  const shown =
    list.length <= LONG_LIST
      ? list
      : list.slice(0, Math.max(limit, open === null ? 0 : list.indexOf(open) + 1));

  /** A change of subject: whatever was open or spread out belongs to the last one. */
  const startOver = () => {
    setSelected(null);
    setLimit(FIRST_ROWS);
  };

  const pickCaliber = (next: string, gunId: string | null = null) => {
    choose({ picked: { caliber: next, gunId } });
    setSearch("");
    startOver();
  };
  const [followed, setFollowed] = useState<string | undefined>(undefined);
  if (linked !== followed) {
    setFollowed(linked);
    if (linked !== undefined && calibers.some((c) => c.id === linked)) pickCaliber(linked);
  }

  return {
    gate,
    hasProfile,
    inline,
    calibers,
    chips,
    caliber,
    /** The gun whose caliber is shown; none while searching. */
    activeGun: query === "" ? (chip?.gunId ?? null) : null,
    /** Whether the caliber shown is one of the player's guns'. */
    isOwnCaliber: chip !== undefined,
    armor,
    armorClass: armorClassOf(armor, data),
    condition,
    search,
    query,
    onlyBuyable,
    sort,
    answer,
    /** How much of a caliber with no answer explodes. */
    explosives,
    list,
    hidden,
    shown,
    isCut: shown.length < list.length,
    open,
    setArmor: (next: Armor) => choose({ armor: next }),
    setArmorClass: (cls: ArmorClass) => choose({ armor: armorPreset(cls, data) }),
    setCondition: (next: number) => choose({ condition: next }),
    setSort: (next: RoundSort) => choose({ sort: next }),
    pickCaliber,
    setSearch: (text: string) => {
      setSearch(text);
      startOver();
    },
    setOnlyBuyable: (on: boolean) => {
      choose({ onlyBuyable: on });
      setSelected(null);
    },
    showAll: () => setLimit(Infinity),
    /** Opens a round from the table. Pressing an open one under its row closes it. */
    toggle: (id: string) => {
      // The list must not shorten, and move the page, when the round that lengthened it closes.
      setLimit(Math.max(limit, shown.length));
      setSelected(inline && open?.round.id === id ? null : id);
    },
    /** Opens a round named above the table, even if the table was leaving it out. */
    reveal: (id: string) => {
      if (!list.some((row) => row.round.id === id)) choose({ onlyBuyable: false });
      setSelected(id);
    },
  };
}

export type AmmoBoardState = ReturnType<typeof useAmmoBoard>;
