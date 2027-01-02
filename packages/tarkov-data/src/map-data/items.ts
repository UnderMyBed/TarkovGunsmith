import { namedItemSchema, once, read } from "../ammo-data/read.js";
import { checkItemNames, type Fail } from "../snapshot/records.js";

/** Names items by id. One that is missing, or has no name, fails the build. */
export function itemNames(items: Readonly<Record<string, unknown>>, fail: Fail) {
  const named = once((id): string => {
    const item = read(namedItemSchema, items[id], `items/${id}`, fail);
    if (item === null) return "";
    checkItemNames(item, fail);
    // Upstream names a whole gun by its preset: "... assault rifle Default".
    return item.name.replace(/ Default$/, "");
  });
  return (id: string, at: string): string => {
    if (items[id] !== undefined) return named(id);
    fail(`${at}: item ${id} is not in the items document`);
    return "";
  };
}
