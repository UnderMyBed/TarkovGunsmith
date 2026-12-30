import type { SatoriOptions } from "satori";

type SatoriFont = NonNullable<SatoriOptions["fonts"]>[number];

const graphemes = new Intl.Segmenter("en", { granularity: "grapheme" });

/**
 * `text` without the characters `fonts` cannot draw. Satori draws a character no font has as the
 * last font's missing-glyph shape, so a name goes through here before it goes on a card.
 *
 * Works one grapheme at a time, because satori picks a font by a grapheme's first character and
 * draws the rest of it, such as a combining accent, with that same font. Decomposed letters are
 * composed first and the gaps left behind are closed. Returns `""` when dropping characters
 * leaves no letter or digit.
 *
 * @example
 * drawableText("Калаш 🔥", embeddedFonts()); // "Калаш"
 */
export function drawableText(text: string, fonts: readonly SatoriFont[]): string {
  const coverage = fonts.map((font) => ({ name: font.name, chars: codePoints(font) }));
  // Card names are set in Chivo, which satori tries before the other fonts.
  coverage.sort((a, b) => Number(b.name === "Chivo") - Number(a.name === "Chivo"));

  let dropped = false;
  let kept = "";
  for (const { segment } of graphemes.segment(text.normalize("NFC").replace(/\s+/g, " "))) {
    const chars = Array.from(segment, (char) => char.codePointAt(0)!);
    const font = coverage.find((f) => f.chars.has(chars[0]!));
    const drawn = chars.filter((char) => font?.chars.has(char));
    dropped ||= drawn.length < chars.length;
    kept += String.fromCodePoint(...drawn);
  }
  if (!dropped) return kept;
  return /[\p{L}\p{N}]/u.test(kept) ? kept.replace(/ +/g, " ").trim() : "";
}

/**
 * Every code point a TrueType font maps to a glyph, read from its `cmap` table. Reads format 4
 * subtables only: they hold the whole Basic Multilingual Plane, and no bundled font goes past it.
 */
function codePoints(font: SatoriFont): Set<number> {
  const bytes = new Uint8Array(font.data);
  const view = new DataView(bytes.buffer);
  const u16 = (at: number) => view.getUint16(at);
  const u32 = (at: number) => view.getUint32(at);
  const covered = new Set<number>();

  const tables = Array.from({ length: u16(4) }, (_, i) => 12 + i * 16);
  const cmapRecord = tables.find((record) => u32(record) === 0x636d6170); // "cmap"
  const cmap = cmapRecord === undefined ? 0 : u32(cmapRecord + 8);
  const subtables = Array.from({ length: cmap && u16(cmap + 2) }, (_, i) => cmap + 4 + i * 8);
  const subtable = subtables.map((r) => cmap + u32(r + 4)).find((at) => u16(at) === 4);
  if (subtable === undefined) throw new Error(`drawableText: no format 4 cmap in ${font.name}`);

  // Four parallel arrays of `segCount` entries: end, start, delta and glyph-array offset.
  const segX2 = u16(subtable + 6);
  const ends = subtable + 14;
  const starts = ends + segX2 + 2;
  for (let i = 0; i < segX2; i += 2) {
    const start = u16(starts + i);
    const delta = u16(starts + segX2 + i);
    const offsetAt = starts + segX2 * 2 + i;
    const offset = u16(offsetAt);
    for (let char = start; char <= u16(ends + i); char++) {
      const entry = offset === 0 ? char : u16(offsetAt + offset + (char - start) * 2);
      if ((offset === 0 || entry !== 0) && ((entry + delta) & 0xffff) !== 0) covered.add(char);
    }
  }
  return covered;
}
