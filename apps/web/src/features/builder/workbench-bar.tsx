import type { ReactNode } from "react";
import { Link } from "@tanstack/react-router";

export interface WorkbenchBarProps {
  /** The weapon picker. */
  picker: ReactNode;
  /** The Theorycraft / My progression switch. */
  modeSwitch?: ReactNode;
}

/**
 * The workbench's top bar: the wordmark, the weapon picker and the mode switch. It stands in for
 * the site masthead on the Builder (`site-chrome.tsx`). It wraps rather than scrolls: at phone
 * width each takes its own row.
 */
export function WorkbenchBar({ picker, modeSwitch }: WorkbenchBarProps) {
  return (
    <section
      aria-label="Workbench"
      className="border-b border-[var(--color-border)] bg-[var(--color-muted)] px-4 py-3 sm:px-6"
    >
      <div className="flex flex-wrap items-center gap-x-5 gap-y-3">
        <Link
          to="/"
          className="flex items-center gap-2 font-display text-base leading-none text-[var(--color-foreground)]"
        >
          <svg aria-hidden width="14" height="12" viewBox="0 0 14 12">
            <path d="M7 0 14 12H0z" className="fill-[var(--color-primary)]" />
          </svg>
          TarkovGunsmith
        </Link>
        <div className="w-full sm:w-auto sm:min-w-64 sm:flex-[0_1_420px]">{picker}</div>
        {modeSwitch && <div className="max-sm:w-full sm:ml-auto">{modeSwitch}</div>}
      </div>
    </section>
  );
}
