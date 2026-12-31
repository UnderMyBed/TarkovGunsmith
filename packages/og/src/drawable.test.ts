import { describe, expect, it } from "vitest";
import { drawableText } from "./drawable.js";
import { loadFonts } from "./fonts.js";

const draw = async (text: string) => drawableText(text, await loadFonts());

describe("drawableText", () => {
  it.each([
    ["Latin with accents", "Recoil King é ü №1 — «GP»"],
    ["Russian", "АБВГДЕЁЖЗИЙКЛМНОПРСТУФХЦЧШЩЪЫЬЭЮЯ абвгдеёжзийклмнопрстуфхцчшщъыьэюя"],
    ["Ukrainian and Belarusian", "ҐґЄєІіЇїЎў"],
    ["Serbian and Macedonian", "ЂђЈјЉљЊњЋћЏџЃѓЅѕЌќ"],
    ["Kazakh", "ӘәҒғҚқҢңӨөҰұҮүҺһ"],
  ])("keeps %s as it is", async (_, text) => {
    expect(await draw(text)).toBe(text);
  });

  it("drops characters no bundled font has and closes the gap they leave", async () => {
    expect(await draw("Калаш 🔥 日本 é ü")).toBe("Калаш é ü");
    expect(await draw("🔥AK🔥")).toBe("AK");
  });

  it("drops the whole of a joined emoji, and only the emoji part of a keycap", async () => {
    expect(await draw("Duo 👨‍👩‍👧 🇺🇦 1️⃣")).toBe("Duo 1");
  });

  it("composes decomposed letters and keeps a stress mark the font can place", async () => {
    expect(await draw("Тихий ёж".normalize("NFD"))).toBe("Тихий ёж");
    expect(await draw("Кала\u0301ш")).toBe("Кала\u0301ш");
  });

  it("drops a mark the letter's own font lacks, even when another font has it", async () => {
    // Chivo has U+0338, but satori draws the mark with the font that has the letter.
    expect(await draw("Ш\u0338ум")).toBe("Шум");
  });

  it("is empty when nothing readable is left", async () => {
    expect(await draw("日本")).toBe("");
    expect(await draw("【日本】 (🔥)!")).toBe("");
  });

  it("keeps a name that was only punctuation to begin with", async () => {
    expect(await draw("!!!")).toBe("!!!");
  });

  it("refuses a font whose characters it cannot read", () => {
    const font = {
      name: "Chivo",
      weight: 700,
      style: "normal",
      data: new ArrayBuffer(12),
    } as const;
    expect(() => drawableText("x", [font])).toThrow("Chivo");
  });
});
