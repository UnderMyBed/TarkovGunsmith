/** Reading the JSON of a stored entry that says which `version` of the site's shape it is in. */

export const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

export function parseJson(raw: string | null): unknown {
  if (raw === null) return null;
  try {
    return JSON.parse(raw) as unknown;
  } catch {
    return null;
  }
}

/** The entries of `value` that are whole numbers from 1 up. Nothing stands for 0. */
export const counts = (value: unknown): [string, number][] =>
  Object.entries(isRecord(value) ? value : {}).filter(
    (entry): entry is [string, number] => Number.isSafeInteger(entry[1]) && Number(entry[1]) > 0,
  );

/** Whether a version after 1 wrote `raw`. Writing over it would lose what that added. */
export function isNewerVersion(raw: string | null): boolean {
  const value = parseJson(raw);
  return isRecord(value) && typeof value["version"] === "number" && value["version"] > 1;
}
