import { cn, focusRing } from "@tarkov/ui";
import { dataDate } from "../nav/data-date.js";

const LINK = cn(
  "text-[var(--color-primary-text)] underline underline-offset-2",
  "max-[43.8125rem]:-my-3.5 max-[43.8125rem]:inline-block max-[43.8125rem]:py-3.5",
  focusRing,
);

/** Whose drawings these are and under which licence, and how old the data is. */
export const MapsFooter = ({ hasDrawing, dataAsOf }: { hasDrawing: boolean; dataAsOf: string }) => (
  <footer className="flex flex-wrap justify-between gap-x-6 gap-y-1 text-[12.5px] text-[var(--color-muted-foreground)]">
    {hasDrawing && (
      <p>
        Red areas are mined or watched by snipers. Map drawings by Shebuka for{" "}
        <a href="https://tarkov.dev" target="_blank" rel="noreferrer" className={LINK}>
          tarkov.dev
        </a>
        ,{" "}
        <a
          href="https://creativecommons.org/licenses/by-nc-sa/4.0/"
          target="_blank"
          rel="noreferrer"
          className={LINK}
        >
          CC BY-NC-SA 4.0
        </a>
        , recolored.
      </p>
    )}
    <p>Data from tarkov.dev, {dataDate(dataAsOf)}.</p>
  </footer>
);
