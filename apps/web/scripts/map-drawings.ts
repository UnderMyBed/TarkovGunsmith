/**
 * Makes the map drawings in `public/maps/`: downloads Shebuka's SVGs, recolours them to this
 * site's palette, and saves each floor as an image of its own. Run it by hand when the source
 * drawings change, then check the alignments in `packages/tarkov-data/src/map-data/drawings.ts`.
 * The drawings have a license of their own, in `public/maps/LICENSE.md`.
 *
 *   pnpm exec tsx scripts/map-drawings.ts              # into public/maps/
 *   pnpm exec tsx scripts/map-drawings.ts /tmp/maps    # somewhere else
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium, type Browser } from "@playwright/test";
import { DRAWINGS } from "@tarkov/data";

const SVG_BASE = "https://assets.tarkov.dev/maps/svg/";

/** Each map's file, and the groups in it that are floors: the ground first, as in `DRAWINGS`. */
const SVGS: Readonly<Record<string, { file: string; layers: readonly string[] }>> = {
  customs: {
    file: "Customs.svg",
    layers: ["Ground_Level", "Second_Floor", "Third_Floor", "Underground_Level"],
  },
  factory: {
    file: "Factory.svg",
    layers: ["Ground_Floor", "Second_Floor", "Third_Floor", "Basement"],
  },
  "ground-zero": {
    file: "GroundZero.svg",
    layers: ["Ground_Level", "Second_Floor", "Third_Floor", "Underground_Level"],
  },
  interchange: {
    file: "Interchange.svg",
    layers: ["Ground_Level", "First_Floor", "Second_Floor"],
  },
  lighthouse: { file: "Lighthouse.svg", layers: ["Ground_Level"] },
  reserve: { file: "Reserve.svg", layers: ["Ground_Level", "Bunkers"] },
  shoreline: {
    file: "Shoreline.svg",
    layers: ["Ground_Level", "Second_Floor", "Third_Floor", "Underground_Level"],
  },
  "streets-of-tarkov": {
    file: "StreetsOfTarkov.svg",
    layers: [
      ...["Ground_Level", "Second_Floor", "Third_Floor", "Fourth_Floor", "Fifth_Floor"],
      "Underground_Level",
    ],
  },
  terminal: { file: "Terminal.svg", layers: ["Ground_Level"] },
  woods: { file: "Woods.svg", layers: ["Ground_Level"] },
};

/** What each class of the drawings is filled with. */
const FILLS = {
  trees: "#22332c",
  cement: "#4b525b",
  land: "#293a33",
  rock: "#4d4b3f",
  water: "#26405a",
  wood: "#4a3c2c",
  tarmac: "#3f4650",
  gravel: "#4f4638",
  building: "#101216",
  floor: "#565e69",
  locked: "#33383f",
  stairs: "#a39a5c",
  task: "#16181b",
};
const STROKES = {
  map_border: "#6b727c",
  fence: "#6b7a72",
  road_tarmac: "#555d68",
  road_gravel: "#4f4638",
  railroad: "#7a5a4c",
  powerline: "#7d7440",
  danger: "#e5484d",
};
const rules = (property: string, colors: Readonly<Record<string, string>>): string =>
  Object.entries(colors)
    .map(([name, color]) => `.${name}{${property}:${color}!important}`)
    .join("");
const PALETTE =
  rules("fill", FILLS) +
  rules("stroke", STROKES) +
  ".danger{fill:#e5484d!important;fill-opacity:.22!important;stroke-opacity:.7}";

const WEBP_QUALITY = 0.8;

async function download(file: string): Promise<string> {
  const response = await fetch(SVG_BASE + file);
  if (!response.ok) throw new Error(`${file}: ${response.status} ${response.statusText}`);
  return (await response.text()).replace(/<\?xml[^>]*>/, "");
}

/** One floor of a drawing as a WebP, in base64. `shown` are the top-level groups that are on it. */
async function drawFloor(
  browser: Browser,
  svg: string,
  size: { width: number; height: number },
  shown: readonly string[],
): Promise<string> {
  const page = await browser.newPage({ viewport: size });
  await page.setContent(
    `<style>body{margin:0}svg{width:${size.width}px!important;height:${size.height}px!important;display:block}</style>${svg}`,
  );
  await page.addStyleTag({ content: PALETTE });
  const missing = await page.evaluate((ids) => {
    const groups = [...document.querySelectorAll<SVGGElement>("svg > g")];
    for (const group of groups) {
      const on = ids.includes(group.id);
      group.style.display = on ? "inline" : "none";
      group.style.opacity = "1";
      // The source hides some floors, and some of their parts, by visibility.
      if (on) for (const part of group.querySelectorAll("g")) part.style.visibility = "visible";
    }
    return ids.filter((id) => !groups.some((group) => group.id === id));
  }, shown);
  if (missing.includes(shown[0]!)) throw new Error(`the drawing has no ${shown[0]}`);
  const png = await page.screenshot({ omitBackground: true });
  const webp = await page.evaluate(
    async ([source, quality]) => {
      const image = new Image();
      image.src = `data:image/png;base64,${source}`;
      await image.decode();
      const canvas = document.createElement("canvas");
      canvas.width = image.width;
      canvas.height = image.height;
      canvas.getContext("2d")!.drawImage(image, 0, 0);
      return canvas.toDataURL("image/webp", quality).split(",")[1]!;
    },
    [png.toString("base64"), WEBP_QUALITY] as const,
  );
  await page.close();
  return webp;
}

async function main(): Promise<void> {
  const out = resolve(
    process.argv[2] ?? fileURLToPath(new URL("../public/maps/", import.meta.url)),
  );
  mkdirSync(out, { recursive: true });
  const browser = await chromium.launch();
  for (const [slug, { ground, floors, viewBox, width, height }] of Object.entries(DRAWINGS)) {
    const source = SVGS[slug];
    const images = [ground, ...floors.flatMap(({ image }) => image ?? [])];
    if (source?.layers.length !== images.length) {
      throw new Error(`${slug}: ${images.length} images, and ${source?.layers.length} layers`);
    }
    const svg = await download(source.file);
    const box = /viewBox="([^"]+)"/.exec(svg)?.[1];
    if (box !== `0 0 ${viewBox.join(" ")}`) {
      throw new Error(`${slug}: the drawing's viewBox is now ${box}; align it again`);
    }
    for (const [index, image] of images.entries()) {
      const layer = source.layers[index]!;
      // Upper floors are drawn with the stairs they share. The ground is drawn with the first
      // floor, where a map has one that isn't a floor of its own.
      const withIt =
        index > 0
          ? ["Stairs_Common"]
          : source.layers.includes("First_Floor")
            ? []
            : ["First_Floor"];
      const webp = await drawFloor(browser, svg, { width, height }, [layer, ...withIt]);
      writeFileSync(join(out, image), webp, "base64");
      process.stdout.write(
        `  ${image}: ${width} x ${height}, ${Math.round((webp.length * 3) / 4 / 1024)} KB\n`,
      );
    }
  }
  await browser.close();
}

await main();
