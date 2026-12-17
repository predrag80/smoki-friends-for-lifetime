import type { CatalogMoment, SmokiMoment } from "@sffl/shared";

/** Pictures of the Smoki moments from the client's design: objects made of Smoki. */
const fileNames: Record<SmokiMoment, string> = {
  MOVIE: "movie",
  MUSIC: "music",
  GAMING: "gaming",
  CHEERING: "cheering",
  SURPRISE: "surprise"
};

/** Picture of a moment on red, for the moment picker. */
export function momentTile(moment: SmokiMoment): string {
  return `/moments/${fileNames[moment]}.webp`;
}

/** The object alone, without a background; null while the design has none (the ball: the tile stands in). */
export function momentIcon(moment: CatalogMoment): string | null {
  return moment === "CHEERING" ? null : `/moments/${fileNames[moment]}-icon.webp`;
}
