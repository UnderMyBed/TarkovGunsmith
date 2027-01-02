import { z } from "zod";

const taskProgress = z.object({
  id: z.string().min(1),
  complete: z.boolean(),
  invalid: z.boolean().optional(),
  failed: z.boolean().optional(),
});

/** How many of something are done. One it can't read counts as missing, not as a failed import. */
const count = z.number().optional().catch(undefined);

const objectiveProgress = taskProgress.extend({ count });

const hideoutModule = z.object({ id: z.string().min(1), complete: z.boolean() });
const hideoutPart = hideoutModule.extend({ count });

/** The entries of a list that can be read: an import is worth having without the others. */
const readable = <T>(entry: z.ZodType<T>) =>
  z
    .array(z.unknown())
    .catch([])
    .transform((list) =>
      list.flatMap((item) => {
        const read = entry.safeParse(item);
        return read.success ? [read.data] : [];
      }),
    );

/**
 * What an import reads of a progression: the `data` of `GET https://tarkovtracker.io/api/v2/progress`.
 * The rest of it is not asked for, and the hideout is read as far as it can be, so a change to
 * either can't stop an import.
 */
export const RawProgressionSchema = z.object({
  tasksProgress: z.array(taskProgress),
  taskObjectivesProgress: z.array(objectiveProgress),
  playerLevel: z.number().int().nonnegative(),
  pmcFaction: z.enum(["USEC", "BEAR"]),
  /** Levels of a station. */
  hideoutModulesProgress: readable(hideoutModule),
  /** Items a level uses up. */
  hideoutPartsProgress: readable(hideoutPart),
});

/** The API answers `{ data, meta }`. A progression on its own is read too. */
export const ProgressionResponseSchema = z.preprocess(
  (body) => (typeof body === "object" && body !== null && "data" in body ? body.data : body),
  RawProgressionSchema,
);

export type RawProgression = z.infer<typeof RawProgressionSchema>;
