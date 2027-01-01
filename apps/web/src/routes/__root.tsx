import { createRootRoute, Link, Outlet, useRouterState } from "@tanstack/react-router";
import { usePlayerProfile } from "@tarkov/data";
import { buttonVariants, cn, focusRing } from "@tarkov/ui";
import { tradersText } from "../features/profile/profile-text.js";

export const Route = createRootRoute({
  component: RootLayout,
});

/**
 * The header, `<main>` and footer around every page. `<main>` has no frame of its own: each page
 * sets its width and margins (`features/nav/page.ts`).
 */
function RootLayout() {
  return (
    <div className="flex min-h-dvh flex-col bg-[var(--color-background)] text-[var(--color-foreground)]">
      {/* First focusable element on every page: a keyboard user can jump the masthead and
       * its nav instead of tabbing through them on every route.
       *
       * Parked off-screen with a transform rather than `sr-only`, and revealed by undoing
       * that transform on focus. `sr-only`/`not-sr-only` both set `position`, as does the
       * `absolute` the revealed state needs — three utilities of equal specificity fighting
       * over one property, settled by whatever order Tailwind happens to emit them in. The
       * transform pair has no such collision, and the `:focus-visible` variant outranks the
       * resting state outright.
       *
       * Styling the appearance behind a focus-visible variant instead would have this file
       * writing one of the primary-border focus classes that `src/styles.test.ts` guards on
       * <Input>'s behalf — and a class apps/web writes itself is emitted by apps/web's own
       * source scan, which silently retires that guard. */}
      <a
        href="#main-content"
        className="absolute left-4 top-4 z-50 -translate-y-[200%] border border-[var(--color-primary)] bg-[var(--color-card)] px-4 py-2 text-11 text-[var(--color-primary-text)] transition-transform focus-visible:translate-y-0"
      >
        Skip to content
      </a>
      <header className="border-b border-[var(--color-border)] bg-[var(--color-muted)]">
        {/* One row from 360 px, in which everything is at its smallest up to 440. Below that the pages
         * get a row of their own. */}
        <div className="mx-auto flex min-h-[66px] w-full max-w-[1520px] items-center gap-x-1 px-3 max-[22.5rem]:flex-wrap max-[22.5rem]:pt-2.5 min-[27.5rem]:gap-x-2 min-[27.5rem]:px-4 sm:gap-x-6 sm:px-6 md:gap-x-9 xl:px-8">
          <Link
            to="/"
            className={cn(
              "flex min-h-11 items-center rounded-[var(--radius)] font-display text-sm leading-none min-[22.5rem]:text-11 min-[24.25rem]:text-12 min-[27.5rem]:text-sm sm:text-lg",
              focusRing,
            )}
          >
            TarkovGunsmith
          </Link>
          <nav
            aria-label="Pages"
            className="flex self-stretch max-[22.5rem]:order-last max-[22.5rem]:h-11 max-[22.5rem]:basis-full sm:gap-2"
          >
            <PageLink to="/builds" under={/^\/(builds|builder)(\/|$)/}>
              Builds
            </PageLink>
            <PageLink to="/ammo" under={/^\/ammo(\/|$)/}>
              Ammo
            </PageLink>
            <PageLink to="/quests" under={/^\/quests(\/|$)/}>
              Quests
            </PageLink>
          </nav>
          <ProfileLink />
        </div>
      </header>
      {/* `tabIndex={-1}` so the skip link above actually MOVES focus here rather than only
       * scrolling: a fragment target that is not focusable leaves focus on the link, and
       * the next Tab resumes in the nav the user just skipped. */}
      <main id="main-content" tabIndex={-1}>
        <Outlet />
      </main>
      <footer className="mt-12 border-t border-[var(--color-border)]">
        <div className="mx-auto flex max-w-[1520px] flex-wrap items-center justify-between gap-3 px-4 py-6 text-11 text-[var(--color-faint)] sm:px-6 xl:px-8">
          <span>TarkovGunsmith · rebuild of Xerxes-17&rsquo;s original</span>
          <span>
            Edition 2026 ·{" "}
            <a
              href="https://github.com/UnderMyBed/TarkovGunsmith"
              target="_blank"
              rel="noreferrer"
              className="text-[var(--color-primary-text)] hover:underline"
            >
              GitHub ↗
            </a>
          </span>
        </div>
      </footer>
    </div>
  );
}

/**
 * Active state is computed from the pathname rather than the router's own `activeOptions`: a
 * shared build and a comparison live under `/builder`, and are builds too.
 */
function PageLink({
  to,
  under,
  children,
}: {
  to: "/builds" | "/ammo" | "/quests";
  /** The pathnames it counts as the current page on. */
  under: RegExp;
  children: string;
}) {
  const active = useRouterState({ select: (st) => under.test(st.location.pathname) });
  return (
    <Link
      to={to}
      activeOptions={{ exact: true }}
      aria-current={active ? "page" : undefined}
      className={cn(
        "flex h-full min-w-11 items-center justify-center border-b-2 px-2 text-15 min-[22.5rem]:px-0.5 min-[22.5rem]:text-13 min-[24.25rem]:px-1 min-[24.25rem]:text-sm min-[27.5rem]:px-1.5 min-[27.5rem]:text-15 sm:px-3",
        active
          ? "border-[var(--color-primary)] font-semibold"
          : "border-transparent text-[var(--color-muted-foreground)] hover:text-[var(--color-foreground)]",
        focusRing,
      )}
    >
      {children}
    </Link>
  );
}

/** The player's level and traders, which is also the way to change them. */
function ProfileLink() {
  const { profile, hasProfile } = usePlayerProfile();
  return (
    <Link
      to="/profile"
      className={cn(
        buttonVariants({ variant: "secondary" }),
        "ml-auto h-11 px-2 max-[24.25rem]:text-13 min-[27.5rem]:px-3 sm:px-4",
      )}
    >
      {hasProfile ? (
        <span>
          Level {profile.level}
          <span className="max-md:hidden">, {tradersText(profile)}</span>
        </span>
      ) : (
        <span>
          Set <span className="max-sm:hidden">your</span> level
        </span>
      )}
    </Link>
  );
}
