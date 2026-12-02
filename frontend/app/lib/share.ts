"use client";

import { saveBlob } from "./download";

export type ShareOutcome = "shared" | "canceled" | "downloaded" | "downloadedNoShare";

/** Loads a private film (with the session cookie) as a file that can be shared or saved. */
export async function fetchFilmFile(url: string, basename: string): Promise<File> {
  const response = await fetch(url, { credentials: "include" });
  if (!response.ok) throw new Error(`download failed: ${response.status}`);
  const blob = await response.blob();
  return new File([blob], `${basename}.mp4`, { type: blob.type || "video/mp4" });
}

/**
 * Shares a film file through the phone's share sheet (WhatsApp, Instagram, Viber…), as in the V2 prototype. Where
 * files cannot be shared (most desktop browsers) or the browser refuses, the file is downloaded instead so it can be
 * shared by hand. Nothing is published anywhere.
 */
export async function shareFilmFile(file: File, text: string): Promise<ShareOutcome> {
  const basename = file.name.replace(/\.mp4$/, "");
  if (typeof navigator.canShare === "function" && navigator.canShare({ files: [file] })) {
    try {
      await navigator.share({ files: [file], title: text, text });
      return "shared";
    } catch (error) {
      if (error instanceof DOMException && error.name === "AbortError") return "canceled";
      saveBlob(file, basename);
      return "downloaded";
    }
  }
  saveBlob(file, basename);
  return "downloadedNoShare";
}
