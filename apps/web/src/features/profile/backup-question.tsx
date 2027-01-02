import { Button } from "@tarkov/ui";

/** Asks before something of the player's is replaced or removed. */
export function Question({
  text,
  yes,
  no,
  onYes,
  onNo,
}: {
  text: string;
  yes: string;
  no: string;
  onYes: () => void;
  onNo: () => void;
}) {
  return (
    <div
      role="alert"
      className="flex flex-col gap-2.5 rounded-[var(--radius)] border border-[var(--color-border-strong)] bg-[var(--color-ask)] px-3 py-3 text-sm"
    >
      <p>{text}</p>
      <div className="flex flex-wrap gap-2">
        <Button className="h-11" onClick={onYes}>
          {yes}
        </Button>
        <Button variant="secondary" className="h-11" onClick={onNo}>
          {no}
        </Button>
      </div>
    </div>
  );
}
