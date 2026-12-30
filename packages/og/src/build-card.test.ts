import { describe, expect, it } from "vitest";
import { buildCard } from "./build-card.js";
import { embeddedFonts } from "./embedded-fonts.js";
import { loadFonts } from "./fonts.js";
import type { BuildCardViewModel } from "./view-model.js";
import { missingGlyphs, renderSvg, textContent } from "./__test-utils__/svg.js";

const vm: BuildCardViewModel = {
  title: "RECOIL KING",
  subtitle: "M4A1",
  modCount: 11,
  availability: "LL3",
  priceRub: 187_240,
  stats: { ergo: 52, recoilV: 88, recoilH: 215, weight: 3.4, accuracy: 1.17 },
};

async function render(model: BuildCardViewModel): Promise<string> {
  const fonts = await loadFonts();
  return renderSvg(buildCard(model), fonts);
}

describe("buildCard", () => {
  it("renders all view-model text into the SVG", async () => {
    const svg = await render(vm);
    const text = textContent(svg);
    expect(text).toMatch(/RECOIL KING/);
    expect(text).toMatch(/M4A1/);
    expect(text).toMatch(/11 mods/);
    expect(text).toMatch(/LL3/);
    expect(text).toMatch(/Shareable/);
    expect(text).toMatch(/Ergo/);
    expect(text).toMatch(/Recoil V/);
    expect(text).toMatch(/Recoil H/);
    expect(text).toMatch(/Weight/);
    expect(text).toMatch(/MOA/);
    expect(text).toMatch(/1\.17/);
    expect(text).toMatch(/Shared build/);
    expect(text).toMatch(/TarkovGunsmith/);
    expect(text).toMatch(/187 240|187,240/);
  });

  it("omits the availability pill when there is none", async () => {
    const text = textContent(await render({ ...vm, availability: null }));
    expect(text).not.toMatch(/LL3/);
    expect(text).toMatch(/11 mods/);
  });

  it("omits the price pill when priceRub is null", async () => {
    const svg = await render({ ...vm, priceRub: null });
    expect(svg).not.toMatch(/₽/);
  });

  it("omits the subtitle when build has no name (title already carries weapon)", async () => {
    const svg = await render({ ...vm, title: "M4A1", subtitle: null });
    const occurrences = (svg.match(/M4A1/g) ?? []).length;
    expect(occurrences).toBe(1);
  });

  it('renders "—" instead of "NaN" for a NaN stat', async () => {
    const svg = await render({
      ...vm,
      stats: { ergo: NaN, recoilV: NaN, recoilH: NaN, weight: NaN, accuracy: NaN },
    });
    expect(svg).toMatch(/—/);
    expect(svg).not.toMatch(/NaN/);
  });

  // Drawn with the embedded copies, which are what the Pages Functions ship.
  it.each(["Калаш", "Їжак", "Калаш 🔥 日本 é ü", "🔥 日本"])(
    "draws no missing-glyph shape for a build named %s",
    async (title) => {
      expect(await missingGlyphs(buildCard({ ...vm, title }), embeddedFonts())).toEqual([]);
    },
  );

  it("draws a Cyrillic name, without the characters it cannot draw", async () => {
    const text = textContent(await render({ ...vm, title: "Калаш 🔥 日本 é ü" }));
    expect(text).toMatch(/Калаш é ü M4A1/);
  });

  it("heads the card with the weapon when nothing in the name can be drawn", async () => {
    const svg = await render({ ...vm, title: "🔥 日本" });
    expect(svg.match(/M4A1/g)).toHaveLength(1);
    // Compared outside the matcher, whose failure message would print both whole SVGs.
    const unnamed = await render({ ...vm, title: "M4A1", subtitle: null });
    expect(svg === unnamed).toBe(true);
  });

  it("cuts a name too wide for one line rather than wrapping it onto the pills", async () => {
    const wide = await render({ ...vm, title: "ШТУРМОВЩИК ЖЁСТКИЙ АКМ" });
    const headlineRows = Array.from(
      wide.matchAll(/<text x="[^"]*" y="([^"]*)"[^>]*font-size="72"/g),
    );
    expect(new Set(headlineRows.map((m) => m[1])).size).toBe(1);
    expect(textContent(wide)).toMatch(/ШТУРМОВЩИК ЖЁСТКИЙ.*… M4A1/);
  });
});
