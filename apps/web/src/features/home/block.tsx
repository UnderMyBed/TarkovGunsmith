import { useEffect, useState, type ReactNode } from "react";
import { Skeleton, cn } from "@tarkov/ui";
import { useKeptFocus } from "../profile/use-kept-focus.js";
import { Panel } from "./panel.js";
import { Trouble } from "./trouble.js";

/** What a block needs of a query behind it. */
export interface BlockQuery {
  readonly isLoading: boolean;
  readonly error: Error | null;
  readonly refetch: () => unknown;
}

/**
 * A block of Home, which neither waits for the others nor fails with them. It is a placeholder
 * until what it is made of is in, and says so when that didn't load. `children` get a way to ask
 * again for what they say is missing.
 */
export function Block({
  title,
  rows,
  queries,
  extras = [],
  patience,
  above,
  className,
  panelClassName,
  children,
}: {
  title: string;
  /** About as many as the block will show. */
  rows: number;
  /** Nothing can be shown without these. */
  queries: readonly BlockQuery[];
  /** These it waits for the first time, and can do without. */
  extras?: readonly BlockQuery[];
  /** How long it waits for them, in milliseconds. Without it, until they are in or have failed. */
  patience?: number;
  /** Over the panel until the block has its own. */
  above?: ReactNode;
  className?: string;
  /** Of the panel until the block has its own, to make it as high. */
  panelClassName?: string;
  children: (askAgain: () => void) => ReactNode;
}) {
  const [hasRetried, setHasRetried] = useState(false);
  const broken = queries.find(({ error, isLoading }) => error !== null && !isLoading)?.error;
  const isLoading = broken !== undefined || queries.some((query) => query.isLoading);
  // Once it has shown, an extra asked for again doesn't take it away.
  const [hasShown, setHasShown] = useState(false);
  const canShow = !isLoading && (hasShown || !extras.some((query) => query.isLoading));
  if (canShow && !hasShown) setHasShown(true);
  useEffect(() => {
    if (isLoading || patience === undefined) return;
    const timer = setTimeout(() => setHasShown(true), patience);
    return () => clearTimeout(timer);
  }, [isLoading, patience]);
  const state = broken ? "failed" : canShow ? "ready" : "loading";
  // "Try again" goes away when pressed, and the placeholder after it. This stays.
  const states = [state, ...extras.map(({ isLoading, error }) => `${isLoading} ${error !== null}`)];
  const block = useKeptFocus<HTMLDivElement>(hasRetried ? states.join() : "");
  const askAgain = () => {
    setHasRetried(true);
    for (const query of [...queries, ...extras]) if (query.error !== null) void query.refetch();
  };
  return (
    <div ref={block} tabIndex={-1} className={cn("min-w-0 outline-none", className)}>
      {state === "ready" ? (
        children(askAgain)
      ) : (
        <>
          {above}
          <Panel title={title} className={cn("h-full", state === "loading" && panelClassName)}>
            {broken ? (
              <Trouble what="This" error={broken} onRetry={askAgain} />
            ) : (
              <div role="status" aria-busy="true" aria-label={`Loading: ${title}`}>
                <Skeleton rows={rows} height="2.625rem" />
              </div>
            )}
          </Panel>
        </>
      )}
    </div>
  );
}
