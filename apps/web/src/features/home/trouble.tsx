import { SnapshotVersionError } from "@tarkov/data";
import { Button } from "@tarkov/ui";

/** What a block's data is missing, and a way to get it. Data of another deploy takes a reload. */
export function Trouble({
  what,
  error,
  onRetry,
}: {
  /** "Prices" */
  what: string;
  error: Error;
  onRetry: () => void;
}) {
  const isOld = error instanceof SnapshotVersionError;
  return (
    <div role="alert" className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2 py-1">
      <p>{isOld ? "The site was updated, so reload the page." : `${what} didn’t load.`}</p>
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
