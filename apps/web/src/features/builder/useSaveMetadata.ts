import { useState } from "react";

export interface UseSaveMetadataResult {
  buildName: string;
  setBuildName: (name: string) => void;
  buildDescription: string;
  setBuildDescription: (description: string) => void;
  /** Whether the player's profile goes with the next share. */
  embedProfileOnSave: boolean;
  setEmbedProfileOnSave: (embed: boolean) => void;
}

/**
 * A build's optional name and notes, saved with it and carried by a shared one, plus whether the
 * player's profile goes along when it is shared.
 */
export function useSaveMetadata(
  initialName: string | undefined,
  initialDescription: string | undefined,
): UseSaveMetadataResult {
  const [buildName, setBuildName] = useState<string>(initialName ?? "");
  const [buildDescription, setBuildDescription] = useState<string>(initialDescription ?? "");
  const [embedProfileOnSave, setEmbedProfileOnSave] = useState(false);

  return {
    buildName,
    setBuildName,
    buildDescription,
    setBuildDescription,
    embedProfileOnSave,
    setEmbedProfileOnSave,
  };
}
