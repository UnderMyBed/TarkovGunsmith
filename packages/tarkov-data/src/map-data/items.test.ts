import { expect, it } from "vitest";
import { itemNames } from "./items.js";

it("names a whole gun without upstream's word for its preset", () => {
  const nameOf = itemNames(
    {
      gun: { id: "gun", name: "Colt M4A1 5.56x45 assault rifle Default", shortName: "M4A1" },
      key: { id: "key", name: "Default key", shortName: "Key" },
    },
    (problem) => expect.unreachable(problem),
  );
  expect(nameOf("gun", "here")).toBe("Colt M4A1 5.56x45 assault rifle");
  expect(nameOf("key", "here")).toBe("Default key");
});
