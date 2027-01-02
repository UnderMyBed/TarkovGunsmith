import type { ReactNode, Ref } from "react";
import { Card, cn, focusRing } from "@tarkov/ui";

/** Details beside a list. They stay in view while it scrolls, and scroll by themselves. */
export const SideCard = ({
  ref,
  id,
  label,
  children,
}: {
  ref?: Ref<HTMLDivElement>;
  id?: string;
  label: string;
  children: ReactNode;
}) => (
  <Card
    ref={ref}
    id={id}
    role="complementary"
    aria-label={label}
    tabIndex={-1}
    className="sticky top-4 max-h-[calc(100dvh-2rem)] overflow-y-auto px-5 py-[18px] outline-none focus-visible:border-[var(--color-ring)]"
  >
    {children}
  </Card>
);

/** One part of the details, under its heading. */
export const Section = ({ title, children }: { title: string; children: ReactNode }) => (
  <>
    <h3 className="mb-1.5 mt-[18px] text-sm font-semibold leading-[1.45]">{title}</h3>
    {children}
  </>
);

/** Goes to something else on the page. */
export const TextButton = ({
  className,
  onPress,
  children,
}: {
  className?: string;
  onPress: () => void;
  children: string;
}) => (
  <button
    type="button"
    onClick={onPress}
    className={cn(
      "min-h-8 rounded-[var(--radius)] text-left text-[var(--color-primary-text)] hover:underline max-[62.5rem]:min-h-11",
      focusRing,
      className,
    )}
  >
    {children}
  </button>
);

/** How a link in the details looks. */
export const DETAIL_LINK = cn(
  "inline-flex min-h-11 items-center rounded-[var(--radius)] text-[var(--color-primary-text)] underline underline-offset-2",
  focusRing,
);
