// @vitest-environment node
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { DRAWINGS } from "@tarkov/data";
import { describe, expect, it } from "vitest";

const FOLDER = join(dirname(fileURLToPath(import.meta.url)), "../../public/maps");

const images = Object.values(DRAWINGS).flatMap(({ width, height, ground, floors }) =>
  [ground, ...floors.flatMap(({ image }) => image ?? [])].map((image) => ({
    image,
    size: [width, height],
  })),
);

/** The size in a WebP's extended header, which one with transparency has. */
function webpSize(path: string): [number, number] {
  const bytes = readFileSync(path);
  expect(bytes.toString("latin1", 8, 16)).toBe("WEBPVP8X");
  return [bytes.readUIntLE(24, 3) + 1, bytes.readUIntLE(27, 3) + 1];
}

describe("the map drawings", () => {
  it.each(images)("$image is there, at the size the map data gives", ({ image, size }) => {
    expect(webpSize(join(FOLDER, image))).toEqual(size);
  });

  it("holds no image nothing shows, and the license", () => {
    const files = readdirSync(FOLDER).filter((file) => file.endsWith(".webp"));
    expect(files.sort()).toEqual(images.map(({ image }) => image).sort());
    expect(existsSync(join(FOLDER, "LICENSE.md"))).toBe(true);
  });
});
