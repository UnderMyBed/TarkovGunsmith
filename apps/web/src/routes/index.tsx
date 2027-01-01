import { createFileRoute, Link } from "@tanstack/react-router";
import { Pill, Stamp } from "@tarkov/ui";

export const Route = createFileRoute("/")({
  component: HomePage,
});

function HomePage() {
  return (
    <div className="mx-auto flex max-w-6xl flex-col gap-8 px-6 py-10">
      {/* ─── hero ─── */}
      <section className="grid gap-10 lg:grid-cols-[3fr_2fr] items-end border-b border-[var(--color-border)] pb-12">
        <div>
          <div className="flex gap-4 text-11 text-[var(--color-faint)] mb-6 flex-wrap">
            <span>Every gun and part</span>
            <span>/ your traders and quests</span>
            <span>/ live prices</span>
          </div>
          <h1 className="font-bold text-88 leading-[0.95]">
            Build the
            <br />
            loadout.
            <br />
            <span className="text-[var(--color-primary-text)]">Know the numbers.</span>
          </h1>
          <p className="mt-6 max-w-[560px] text-lg text-[var(--color-muted-foreground)]">
            Pick a gun and swap its parts one by one, or let Auto build do it. You always see what
            each part changes, where to buy it and what you can&apos;t get yet.
          </p>
          <div className="mt-8 flex flex-wrap gap-3">
            <Link
              to="/builds"
              className="inline-flex items-center gap-2 border border-[var(--color-primary)] bg-[var(--color-primary)] text-[var(--color-primary-foreground)] text-12 font-semibold h-10 px-5 rounded-[var(--radius)] hover:brightness-110 transition-colors"
            >
              Open the Builder
            </Link>
          </div>
          <div className="mt-3">
            <Link
              to="/builder/compare"
              className="text-sm text-[var(--color-muted-foreground)] hover:text-[var(--color-primary-text)] transition-colors"
            >
              or compare two builds
            </Link>
          </div>
        </div>

        {/* Hero right — sample build readout */}
        <div className="border-l border-[var(--color-border)] pl-8 flex flex-col gap-5">
          <div className="flex items-baseline justify-between">
            <span className="text-11 text-[var(--color-muted-foreground)]">Sample build</span>
            <Stamp tone="accent">Shareable</Stamp>
          </div>
          <div>
            <div className="font-bold text-2xl leading-none text-[var(--color-foreground)]">
              M4A1
            </div>
            <div className="mt-1 text-11 text-[var(--color-faint)]">14 parts</div>
          </div>
          <dl className="grid grid-cols-2 gap-4">
            <HeroStat label="Ergonomics" value="72" delta="+25" deltaTone="up" />
            <HeroStat label="Vertical recoil" value="37" delta="−34%" deltaTone="up" />
            <HeroStat label="Weight" value="3.90" suffix="kg" delta="+0.80" deltaTone="down" />
            <HeroStat label="Accuracy" value="2.1" suffix="MOA" />
          </dl>
          <div className="flex gap-3 items-center text-11">
            <Pill tone="accent">LL4</Pill>
            <Pill tone="default">Flea unlocked</Pill>
            <Pill tone="muted">12 quests</Pill>
          </div>
        </div>
      </section>

      {/* ─── auto build strip ─── */}
      <section
        aria-label="Auto build"
        className="rounded-[var(--radius-panel)] border border-[var(--color-primary)] bg-[color-mix(in_srgb,var(--color-primary)_6%,transparent)] grid gap-6 px-6 py-5 items-center sm:grid-cols-[1fr_auto]"
      >
        <div>
          <h2 className="font-bold text-20 leading-tight text-[var(--color-foreground)]">
            Say what the gun must have. Auto build picks the rest.
          </h2>
          <p className="mt-1 text-13 leading-[1.5] text-[var(--color-muted-foreground)]">
            Keep the parts you want and leave others out. It finds the best builds between high
            ergonomics and low recoil, from what you can buy.
          </p>
        </div>
        <Link
          to="/builds"
          className="inline-flex items-center justify-center gap-2 border border-[var(--color-primary)] bg-[var(--color-primary)] text-[var(--color-primary-foreground)] text-13 font-semibold h-11 px-4 rounded-[var(--radius)] hover:brightness-110 transition-colors"
        >
          Pick a gun
        </Link>
      </section>

      {/* ─── what it does ─── */}
      <section aria-label="What TarkovGunsmith does">
        <h2 className="mb-5 text-13 font-semibold text-[var(--color-muted-foreground)]">
          What it does
        </h2>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {FEATURES.map(({ title, body }) => (
            <div
              key={title}
              className="rounded-[var(--radius-panel)] border border-[var(--color-border)] bg-[var(--color-card)] p-5"
            >
              <h3 className="font-bold text-20">{title}</h3>
              <p className="mt-3 text-13 leading-[1.5] text-[var(--color-muted-foreground)]">
                {body}
              </p>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}

const FEATURES = [
  {
    title: "Your builds",
    body: "Every change is saved in this browser. Nothing to sign up for.",
  },
  {
    title: "One profile",
    body: "Set your level and traders once, or bring them from TarkovTracker. Every build is checked against them.",
  },
  {
    title: "Buy list",
    body: "What to buy, from whom and for how much, with a check against the Gunsmith quests.",
  },
  {
    title: "Share and compare",
    body: "Send any build as a link, or put two side by side.",
  },
] as const;

function HeroStat({
  label,
  value,
  suffix,
  delta,
  deltaTone,
}: {
  readonly label: string;
  readonly value: string;
  readonly suffix?: string;
  readonly delta?: string;
  readonly deltaTone?: "up" | "down";
}) {
  return (
    <div>
      <dt className="text-11 text-[var(--color-muted-foreground)]">{label}</dt>
      <dd className="mt-1 font-mono text-22 leading-none tabular-nums">
        {value}
        {suffix && <span className="ml-1 text-13 text-[var(--color-faint)]">{suffix}</span>}
        {delta && (
          <span
            className={
              "ml-2 text-13 " +
              (deltaTone === "up"
                ? "text-[var(--color-better)]"
                : deltaTone === "down"
                  ? "text-[var(--color-worse)]"
                  : "text-[var(--color-muted-foreground)]")
            }
          >
            {delta}
          </span>
        )}
      </dd>
    </div>
  );
}
