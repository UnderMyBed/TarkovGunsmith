import { useId, type ReactNode } from "react";
import { Button, cn } from "@tarkov/ui";

/** The line between the parts of a list. */
export const LIST_BAR = "border-t border-[var(--color-border)]";

/** Some rows of a list under a heading, when there is one to say. */
export function ListGroup({
  title,
  note,
  count,
  children,
}: {
  title: string;
  note: string;
  count: number | null;
  children: ReactNode;
}) {
  const id = useId();
  return (
    <section aria-labelledby={title === "" ? undefined : id}>
      {title !== "" && (
        <div className={cn(LIST_BAR, "bg-[var(--color-muted)] px-4 pb-2 pt-3")}>
          <h2 id={id} className="text-15 font-semibold">
            {title}
            {count !== null && (
              <>
                {" "}
                <span className="ml-0.5 text-13 font-normal text-[var(--color-muted-foreground)]">
                  {count}
                </span>
              </>
            )}
          </h2>
          {note !== "" && <p className="text-13 text-[var(--color-muted-foreground)]">{note}</p>}
        </div>
      )}
      <ul>{children}</ul>
    </section>
  );
}

/** What a list says in place of its rows. */
export const ListEmpty = ({ children }: { children: string }) => (
  <p className={cn(LIST_BAR, "px-4 py-[18px] text-[var(--color-foreground-2)]")}>{children}</p>
);

/** The button under a list that starts cut. */
export const ShowAll = ({ total, onPress }: { total: number; onPress: () => void }) => (
  <div className={cn(LIST_BAR, "px-4 py-[18px]")}>
    <Button
      variant="secondary"
      className="h-11 px-3 text-15 font-semibold text-[var(--color-foreground-2)]"
      onClick={onPress}
    >
      Show all {total}
    </Button>
  </div>
);
