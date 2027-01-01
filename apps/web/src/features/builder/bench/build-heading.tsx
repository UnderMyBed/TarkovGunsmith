import { useEffect, useRef, useState, type ReactNode } from "react";
import { Button, Input } from "@tarkov/ui";

/** The build's name, renamed in place, with the page's actions beside it. */
export function BuildHeading({
  name,
  fallback,
  onRename,
  beside,
  children,
}: {
  name: string;
  /** Shown for a build with no name. */
  fallback: string;
  onRename: (name: string) => void;
  /** Shown beside the name. On a phone it goes under the actions. */
  beside?: ReactNode;
  children: ReactNode;
}) {
  const [editing, setEditing] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const rename = useRef<HTMLButtonElement>(null);
  const wasEditing = useRef(false);
  useEffect(() => {
    if (editing) input.current?.select();
    else if (wasEditing.current) rename.current?.focus();
    wasEditing.current = editing;
  }, [editing]);

  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-2.5">
      {editing ? (
        <form
          className="flex min-w-0 flex-1 items-center gap-2 sm:max-w-md"
          onSubmit={(e) => {
            e.preventDefault();
            onRename((input.current?.value ?? "").trim());
            setEditing(false);
          }}
        >
          <h1 className="sr-only">{name || fallback}</h1>
          <Input
            ref={input}
            aria-label="Build name"
            defaultValue={name}
            maxLength={60}
            placeholder={fallback}
            className="h-11 min-w-0 flex-1 text-lg"
            onKeyDown={(e) => {
              if (e.key === "Escape") setEditing(false);
            }}
          />
          <Button type="submit" variant="secondary" className="h-11">
            Save name
          </Button>
        </form>
      ) : (
        <div className="flex min-w-0 items-center gap-1">
          <h1 className="min-w-0 break-words text-[22px] font-bold leading-[1.15]">
            {name || fallback}
          </h1>
          <Button
            ref={rename}
            variant="ghost"
            className="h-11 px-2.5 text-13"
            onClick={() => setEditing(true)}
          >
            Rename
          </Button>
        </div>
      )}
      <div className="min-w-0 max-sm:order-last max-sm:w-full sm:w-64">{beside}</div>
      <div className="flex flex-wrap items-center gap-2 max-sm:w-full max-sm:*:flex-1 sm:ml-auto">
        {children}
      </div>
    </div>
  );
}
