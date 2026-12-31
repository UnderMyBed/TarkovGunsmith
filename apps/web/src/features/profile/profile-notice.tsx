import type { ReactNode } from "react";
import { Link } from "@tanstack/react-router";
import { usePlayerProfile } from "@tarkov/data";
import { buttonVariants, cn } from "@tarkov/ui";

/** With no profile set, says that everything counts as unlocked, and where to change that. */
export function ProfileNotice({
  children,
  className,
}: {
  children?: ReactNode;
  className?: string;
}) {
  const { hasProfile } = usePlayerProfile();
  if (hasProfile) return null;
  return (
    <div
      className={cn(
        "flex flex-wrap items-center justify-between gap-x-6 gap-y-2 rounded-[var(--radius-panel)] bg-[var(--color-selected)] px-4 py-2.5 text-sm",
        className,
      )}
    >
      <p className="min-w-0 flex-[1_1_16rem]">
        {children ?? "Everything counts as unlocked. Set your level to see what you can buy."}
      </p>
      <Link to="/profile" className={cn(buttonVariants({ variant: "secondary" }), "h-11")}>
        Set my level
      </Link>
    </div>
  );
}
