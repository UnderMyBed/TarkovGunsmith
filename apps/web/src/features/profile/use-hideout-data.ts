import type { ImportedHideout } from "@tarkov/data";

/**
 * STUB: delete this file once `@tarkov/data` exports `useHideoutData`, and import that in
 * `tarkovtracker-card.tsx`. Until then an import says the hideout didn't load.
 */
export function useHideoutData(_options: { enabled: boolean }): {
  readonly data: Pick<ImportedHideout, "stations"> | undefined;
  readonly error: Error | null;
} {
  return NO_DATA;
}

const NO_DATA = { data: undefined, error: new Error("The hideout data isn't built yet.") };
