import { saveEdit, type BuildEdit } from "../features/builds/saved-builds.js";

/** Stores a build of the player's own, as its editor would, and gives the address it opens at. */
export function saveTestBuild(
  build: Pick<BuildEdit, "weaponId"> & Partial<BuildEdit>,
  id = "mine",
  updatedAt = 1,
): string {
  const blank = {
    attachments: {},
    orphaned: [],
    name: "",
    description: "",
    locked: [],
    aside: [],
    bought: null,
  };
  if (!saveEdit(id, { ...blank, ...build }, updatedAt))
    throw new Error("storage refused the build");
  return `/builds/${id}`;
}

/** Sets the player's profile, as `/profile` would. Without one, everything counts as unlocked. */
export function setTestProfile(profile: object): void {
  localStorage.setItem("tg:player-profile", JSON.stringify(profile));
}
