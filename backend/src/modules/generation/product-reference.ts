import { readFile } from "node:fs/promises";

import type { LifePeriod } from "@sffl/shared";
import sharp from "sharp";

const MAX_SIDE = 1024;

/** Packshot normalised to a PNG of at most 1024 px, so every request sends the same small reference. */
export async function loadProductReference(path: string): Promise<{ data: Buffer; mimeType: string }> {
  const data = await sharp(await readFile(path))
    .rotate()
    .resize(MAX_SIDE, MAX_SIDE, { fit: "inside", withoutEnlargement: true })
    .png()
    .toBuffer();
  return { data, mimeType: "image/png" };
}

const cache = new Map<string, Promise<{ data: Buffer; mimeType: string } | undefined>>();

/**
 * Packshot from a file path; undefined when no path is set or when the file cannot be read (generation then
 * continues without the package instead of failing). Each file is loaded once.
 */
export function getProductReference(path: string | undefined): Promise<{ data: Buffer; mimeType: string } | undefined> {
  if (!path) return Promise.resolve(undefined);
  let loaded = cache.get(path);
  if (!loaded) {
    loaded = loadProductReference(path).catch((error: unknown) => {
      console.error(`Product reference ${path} could not be loaded; photos are made without it.`, error);
      return undefined;
    });
    cache.set(path, loaded);
  }
  return loaded;
}

export type Packshot = { image: { data: Buffer; mimeType: string } | undefined; past: boolean };

/**
 * Packshot for a period (visual direction): the old package for Juče when PRODUCT_REFERENCE_IMAGE_PAST is set and
 * readable, otherwise today's package (PRODUCT_REFERENCE_IMAGE). Jednog dana uses today's packshot; the prompt asks
 * for an evolved design that keeps the red colour and the brand.
 */
export async function getPackshotFor(
  period: LifePeriod,
  paths: { current: string | undefined; past: string | undefined }
): Promise<Packshot> {
  if (period === "YESTERDAY" && paths.past) {
    const past = await getProductReference(paths.past);
    if (past) return { image: past, past: true };
  }
  return { image: await getProductReference(paths.current), past: false };
}
