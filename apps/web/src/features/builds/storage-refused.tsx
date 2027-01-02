/** The browser refused to store a build. */
export function StorageRefused() {
  return (
    <p
      role="alert"
      className="rounded-[var(--radius-panel)] border border-[var(--color-destructive)] bg-[var(--color-card)] px-4 py-3 text-sm"
    >
      This browser didn&apos;t let us save the build. Its storage is full or turned off.
    </p>
  );
}
