import { beforeAll, describe, expect, it } from "vitest";
import type { PricedPreset } from "@tarkov/data";
import { capturedBench } from "../../../test/bench.js";
import { M4A1, M4A1_24, M4A1_2K17 } from "../../../test/m4a1-24.js";
import { closestPicture, pictureCaption, presetName } from "./picture.js";

const weapon = { id: M4A1, shortName: "M4A1" };
let presets: readonly PricedPreset[];
beforeAll(async () => {
  presets = (await capturedBench(M4A1)).presets;
});

describe("closestPicture", () => {
  it("picks the preset that shows the most of the build, and says how much", () => {
    const picture = closestPicture(weapon, presets, M4A1_24);
    expect(picture).toEqual({ itemId: M4A1_2K17, name: "2k17 NY", shown: 21, exact: false });
    expect(pictureCaption(picture, 24)).toBe(
      "Picture: 2k17 NY preset, the closest match. It shows 21 of your 24 parts.",
    );
  });

  it("only names the preset on an exact match", () => {
    const picture = closestPicture(weapon, presets, presets[1]!.attachments);
    expect(picture.itemId).toBe(presets[1]!.id);
    expect(pictureCaption(picture, 19)).toBe("Picture: SOPMOD II preset.");
  });

  it("is not exact when the preset has parts the build took off", () => {
    const [first, ...rest] = Object.entries(presets[1]!.attachments).reverse();
    expect(first).toBeDefined();
    expect(closestPicture(weapon, presets, Object.fromEntries(rest)).exact).toBe(false);
  });

  it("goes to the default preset on a tie", () => {
    const nothingShared = { mod_magazine: "no-preset-has-this" };
    expect(closestPicture(weapon, presets, nothingShared).itemId).toBe(presets[0]!.id);
  });

  it("skips presets with made-up ids, down to the bare gun", () => {
    const madeUp = { ...presets[0]!, id: "707265736574000000000008" };
    const picture = closestPicture(weapon, [madeUp], madeUp.attachments);
    expect(picture).toMatchObject({ itemId: M4A1, name: null, exact: false });
    expect(pictureCaption(picture, 12)).toBe("Picture: the bare gun, without your parts.");
  });

  it("shows the bare gun for an empty build", () => {
    expect(pictureCaption(closestPicture(weapon, presets, {}), 0)).toBe("Picture: the bare gun.");
  });
});

it("calls a preset named only for its gun the default", () => {
  expect(presetName({ shortName: "PM" }, "PM")).toBe("default");
  expect(presetName({ shortName: "AK Custom" }, "PM")).toBe("AK Custom");
});
