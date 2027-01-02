import { expect, it } from "vitest";
import { duration, rub, sentences, shortRub, times } from "./words.js";

it("writes roubles in full", () => {
  expect([35_000, -34_716.4, 0, -0.3].map(rub)).toEqual(["₽35,000", "−₽34,716", "₽0", "₽0"]);
});

it("rounds larger sums, and never to nothing", () => {
  expect([300, 1_499, 831_999, 999_600, 5_349_000, 1_250_000_000].map(shortRub)).toEqual([
    "₽300",
    "₽1,000",
    "₽832,000",
    "₽1 million",
    "₽5.3 million",
    "₽1,250 million",
  ]);
});

it("writes times as people say them", () => {
  const hour = 3_600;
  expect([0, 20, 900, hour, 7_100, 47 * hour, 48 * hour, 217 * hour].map(duration)).toEqual([
    "no time",
    "1 min",
    "15 min",
    "1 hour",
    "1 h 58 min",
    "47 hours",
    "2 days",
    "9 days 1 h",
  ]);
  // 71 h 45 min is three days, not "2 days 24 h".
  expect(duration(71.75 * hour)).toBe("3 days");
});

it("joins what there is to say", () => {
  expect(sentences("A", "", "B")).toBe("A. B");
  // A craft can use up part of an item.
  expect([1, 1_200, 0.66].map(times)).toEqual(["", " ×1,200", " ×0.66"]);
});
