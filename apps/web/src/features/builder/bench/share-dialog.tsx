import { useId } from "react";
import {
  Button,
  Dialog,
  DialogBody,
  DialogPanel,
  DialogTitle,
  Input,
  cn,
  focusRing,
} from "@tarkov/ui";
import type { UseShareBuildResult } from "../useShareBuild.js";
import type { UseSaveMetadataResult } from "../useSaveMetadata.js";

/** Names the build, takes notes for it, and makes its link. Nothing is sent before the button. */
export function ShareDialog({
  open,
  onClose,
  meta,
  share,
  canAttachProfile,
  onShare,
}: {
  open: boolean;
  onClose: () => void;
  meta: UseSaveMetadataResult;
  share: UseShareBuildResult;
  /** A build made with every gate open was not made under the profile, so it carries none. */
  canAttachProfile: boolean;
  onShare: () => void;
}) {
  const titleId = useId();
  const nameId = useId();
  const notesId = useId();
  const linkId = useId();
  const label = "text-13 text-[var(--color-muted-foreground)]";
  return (
    <Dialog open={open} onClose={onClose} labelledBy={titleId}>
      <DialogPanel className="mx-4 w-[calc(100vw-2rem)] max-w-md">
        <DialogTitle id={titleId}>Share this build</DialogTitle>
        <DialogBody className="flex flex-col gap-4">
          <div className="flex flex-col gap-1">
            <label htmlFor={nameId} className={label}>
              Name
            </label>
            <Input
              id={nameId}
              value={meta.buildName}
              maxLength={60}
              placeholder="Optional"
              onChange={(e) => {
                meta.setBuildName(e.target.value);
                share.reset();
              }}
            />
          </div>
          <div className="flex flex-col gap-1">
            <label htmlFor={notesId} className={label}>
              Notes
            </label>
            <textarea
              id={notesId}
              value={meta.buildDescription}
              maxLength={280}
              rows={3}
              placeholder="Optional"
              onChange={(e) => {
                meta.setBuildDescription(e.target.value);
                share.reset();
              }}
              className={cn(
                "resize-y rounded-[var(--radius)] border border-[var(--color-border-strong)] bg-[var(--color-input)] px-3 py-2 text-sm placeholder:text-[var(--color-faint)]",
                focusRing,
              )}
            />
          </div>
          {canAttachProfile && (
            <label className="flex items-start gap-2 text-sm">
              <input
                type="checkbox"
                className="mt-1"
                checked={meta.embedProfileOnSave}
                onChange={(e) => {
                  meta.setEmbedProfileOnSave(e.target.checked);
                  share.reset();
                }}
              />
              <span>
                Attach my progression
                <span className="block text-13 text-[var(--color-muted-foreground)]">
                  Your level, traders and finished quests, so others see what you could buy.
                </span>
              </span>
            </label>
          )}
          {(share.blocked !== null || share.saveFailed) && (
            <p role="alert" className="text-sm text-[var(--color-destructive)]">
              {share.blocked ?? "The link couldn't be made. Try again."}
            </p>
          )}
          {share.shareUrl === null ? (
            <Button
              className="h-11"
              onClick={onShare}
              disabled={share.isSaving || share.blocked !== null}
            >
              {share.isSaving ? "Making the link…" : "Copy link"}
            </Button>
          ) : (
            <div className="flex flex-col gap-1">
              <label htmlFor={linkId} className={label}>
                <span role="status">
                  {share.copied ? "Link copied" : "Copy this link to share the build"}
                </span>
              </label>
              <Input
                id={linkId}
                readOnly
                value={share.shareUrl}
                onFocus={(e) => e.target.select()}
                className="font-mono text-13"
              />
            </div>
          )}
          <Button variant="ghost" className="h-11" onClick={onClose}>
            Close
          </Button>
        </DialogBody>
      </DialogPanel>
    </Dialog>
  );
}
