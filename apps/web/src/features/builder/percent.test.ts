import { expect, it } from "vitest";
import { signedPercent } from "./percent.js";

it.each([
  [16, "+16%"],
  [-10.25, "−10.3%"],
  [0.04, "0%"],
  [-0.04, "0%"],
])("writes %d as %s", (percent, text) => {
  expect(signedPercent(percent)).toBe(text);
});
