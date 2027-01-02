import { expect, it } from "vitest";
import { questNames } from "./words.js";

it("quotes quest names", () => {
  expect(questNames([{ name: "Debut" }, { name: "Setup" }])).toBe("“Debut” and “Setup”");
});
