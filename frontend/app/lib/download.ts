"use client";

/** File extension for a downloaded file (generated photos are WebP; older ones may be JPEG or PNG; films are MP4). */
export function imageExtension(contentType: string | null | undefined): string {
  if (contentType?.includes("mp4")) return "mp4";
  if (contentType?.includes("png")) return "png";
  if (contentType?.includes("jpeg")) return "jpg";
  return "webp";
}

/**
 * Saves a private media file (served by the API with the session cookie) to the device. A plain `<a download>`
 * does not work across the app/api hosts, so the file is fetched and saved from a local object URL.
 * `basename` is the file name without extension; the extension follows the file type.
 */
export async function downloadMedia(url: string, basename: string): Promise<void> {
  const response = await fetch(url, { credentials: "include" });
  if (!response.ok) throw new Error(`download failed: ${response.status}`);
  saveBlob(await response.blob(), basename);
}

/** Saves a file that is already in memory; the extension follows its type. */
export function saveBlob(blob: Blob, basename: string): void {
  const objectUrl = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = objectUrl;
  link.download = `${basename}.${imageExtension(blob.type)}`;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(objectUrl), 10_000);
}
