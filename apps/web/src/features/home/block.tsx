import { useState, type ReactNode } from "react";
import { SnapshotVersionError } from "@tarkov/data";
import { Button, Skeleton } from "@tarkov/ui";
import { useKeptFocus } from "../profile/use-kept-focus.js";
import { Panel } from "./panel.js";

/** What a block needs of each query behind it. */
export interface BlockQuery {
  readonly isLoading: boolean;
  readonly error: Error | null;
  readonly refetch: () => unknown;
}

/** The first that failed. */
const failed = (queries: readonly BlockQuery[]) =>
  queries.find(({ error, isLoading }) => error !== null && !isLoading);

/**
 * A block of Home whose data is on its way, or didn't load. The others don't wait for it. Shows
 * `children` once every query is in.
 */
export function Block({
  title,
  rows,
  queries,
  className,
  children,
}: {
  title: string;
  /** About as many as the block will show. */
  rows: number;
  queries: readonly BlockQuery[];
  className?: string;
  children: () => ReactNode;
}) {
  const [hasRetried, setHasRetried] = useState(false);
  const broken = failed(queries);
  const state = broken !== undefined ? "failed" : queries.some((q) => q.isLoading) ? "loading" : "";
  // "Try again" goes away when pressed.
  const text = useKeptFocus<HTMLDivElement>(hasRetried ? state : "");
  if (state === "") return children();
  return (
    <Panel title={title} className={className}>
      <div ref={text} tabIndex={-1} className="outline-none">
        {broken !== undefined ? (
          <BlockError
            error={broken.error}
            onRetry={() => {
              setHasRetried(true);
              for (const query of queries) if (query.error !== null) void query.refetch();
            }}
          />
        ) : (
          <div role="status" aria-busy="true" aria-label={`Loading: ${title}`}>
            <Skeleton rows={rows} height="2.625rem" />
          </div>
        )}
      </div>
    </Panel>
  );
}

function BlockError({ error, onRetry }: { error: Error | null; onRetry: () => void }) {
  const isOld = error instanceof SnapshotVersionError;
  return (
    <div role="alert" className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2">
      <p>
        {isOld
          ? "The site was updated, so reload the page."
          : "This didn’t load. Check your connection, then try again."}
      </p>
      <Button
        variant="secondary"
        className="h-11"
        onClick={isOld ? () => window.location.reload() : onRetry}
      >
        {isOld ? "Reload" : "Try again"}
      </Button>
    </div>
  );
}
