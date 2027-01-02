import { expect, it } from "vitest";
import { fold, textSearch } from "./search.js";

it("folds case, punctuation and either kind of apostrophe away", () => {
  expect(fold("  Pets Won't Need It - Part 1 ")).toBe("pets wont need it part 1");
  expect(fold("won’t")).toBe("wont");
  expect(fold(".*(")).toBe("");
});

it("finds a part of a text, wherever the spaces are", () => {
  const found = (query: string, text: string) => textSearch(query)?.holds(fold(text));
  expect(found("WIRES", "Bundle of wires")).toBe(true);
  expect(found("greenbat", "Green Bat lithium battery")).toBe(true);
  expect(found("wi fi", "WI-FI Camera")).toBe(true);
  expect(found("ires of", "Bundle of wires")).toBe(false);
});

it("looks for nothing when too little is left of a search", () => {
  expect([textSearch("  "), textSearch("c++"), textSearch(".*(")]).toEqual([null, null, null]);
  expect(textSearch("c")?.part).toBe("c");
});
