import { z } from "zod";

const taskProgress = z.object({
  id: z.string().min(1),
  complete: z.boolean(),
  invalid: z.boolean().optional(),
  failed: z.boolean().optional(),
});

const objectiveProgress = taskProgress.extend({
  /** How many of them are done. One it can't read counts as missing, not as a failed import. */
  count: z.number().optional().catch(undefined),
});

/**
 * What an import reads of a progression: the `data` of `GET https://tarkovtracker.io/api/v2/progress`.
 * The rest of it, such as the hideout, is not asked for, so a change to it can't stop an import.
 */
export const RawProgressionSchema = z.object({
  tasksProgress: z.array(taskProgress),
  taskObjectivesProgress: z.array(objectiveProgress),
  playerLevel: z.number().int().nonnegative(),
  pmcFaction: z.enum(["USEC", "BEAR"]),
});

/** The API answers `{ data, meta }`. A progression on its own is read too. */
export const ProgressionResponseSchema = z.preprocess(
  (body) => (typeof body === "object" && body !== null && "data" in body ? body.data : body),
  RawProgressionSchema,
);

export type RawProgression = z.infer<typeof RawProgressionSchema>;
