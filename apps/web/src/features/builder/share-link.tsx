import { useId, useState } from "react";
import { Button, Input } from "@tarkov/ui";
import type { ShareLink } from "./useShareBuild.js";

/** The button that makes a link, then the link itself. Nothing is sent before the button. */
export function MakeLink({ link, of }: { link: ShareLink; of: string }) {
  const id = useId();
  const problem = link.blocked ?? link.failure;
  return (
    <>
      {problem !== null && (
        <p role="alert" className="text-sm text-[var(--color-destructive)]">
          {problem}
        </p>
      )}
      {link.shareUrl === null ? (
        <Button
          className="h-11"
          onClick={link.share}
          disabled={link.isSaving || link.blocked !== null}
        >
          {link.isSaving ? "Making the link…" : "Copy link"}
        </Button>
      ) : (
        <div className="flex flex-col gap-1">
          <label htmlFor={id} className="text-13 text-[var(--color-muted-foreground)]">
            <span role="status">
              {link.copied ? "Link copied" : `Copy this link to share the ${of}`}
            </span>
          </label>
          <Input
            id={id}
            readOnly
            value={link.shareUrl}
            onFocus={(e) => e.target.select()}
            className="font-mono text-13"
          />
        </div>
      )}
    </>
  );
}

/** Whether the player's profile goes with a link. */
export function AttachProfile({
  checked,
  onChange,
}: {
  checked: boolean;
  onChange: (attach: boolean) => void;
}) {
  return (
    <label className="flex items-start gap-2 text-sm">
      <input
        type="checkbox"
        className="mt-1"
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
      />
      <span>
        Attach my progression
        <span className="block text-13 text-[var(--color-muted-foreground)]">
          Your level, traders and finished quests, so others see what you could buy.
        </span>
      </span>
    </label>
  );
}

/** Copies this page's address, or shows it when the browser refuses the clipboard. */
export function CopyLink() {
  const [copied, setCopied] = useState<"yes" | "refused" | null>(null);
  const url = window.location.origin + window.location.pathname;
  return (
    <>
      <span
        role="status"
        className={copied === null ? "sr-only" : "text-13 text-[var(--color-muted-foreground)]"}
      >
        {copied === "yes" && "Link copied"}
        {copied === "refused" && url}
      </span>
      <Button
        variant="secondary"
        className="h-11"
        onClick={() => {
          void navigator.clipboard.writeText(url).then(
            () => setCopied("yes"),
            () => setCopied("refused"),
          );
        }}
      >
        Copy link
      </Button>
    </>
  );
}
