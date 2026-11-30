"use client";

import type { PhotoUploadResponse } from "@sffl/shared";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";

import { apiFetch, errorCode } from "./api";

const MAX_BYTES = 10 * 1024 * 1024;
const ACCEPTED_TYPES = ["image/jpeg", "image/png", "image/webp"];
/** Longest side sent to the server; the server keeps at most 1600 px anyway, so nothing is lost. */
const UPLOAD_MAX_SIDE = 1600;
/** Upload + face check normally take a few seconds; never leave the user waiting forever. */
const UPLOAD_TIMEOUT_MS = 90_000;

/**
 * Shrinks phone photos (often 3–10 MB) to a ~0.3–0.6 MB JPEG before upload, so slow mobile connections
 * do not stall. Falls back to the original file when the browser cannot decode it.
 */
async function shrinkForUpload(file: File): Promise<Blob> {
  try {
    const bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
    const scale = Math.min(1, UPLOAD_MAX_SIDE / Math.max(bitmap.width, bitmap.height));
    if (scale === 1 && file.size < 1.5 * 1024 * 1024) {
      bitmap.close();
      return file;
    }
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(bitmap.width * scale);
    canvas.height = Math.round(bitmap.height * scale);
    canvas.getContext("2d")?.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    bitmap.close();
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.9));
    return blob ?? file;
  } catch {
    return file;
  }
}

/** Checks the file locally, then uploads it to POST /photos (face check on the server) and refreshes the story. */
export function usePhotoUpload(onUploaded?: () => void) {
  const queryClient = useQueryClient();
  const [error, setError] = useState<string | null>(null);
  const upload = useMutation({
    mutationFn: async (file: File) => {
      const form = new FormData();
      form.append("photo", await shrinkForUpload(file), "photo.jpg");
      return apiFetch<PhotoUploadResponse>("/photos", { method: "POST", form, timeoutMs: UPLOAD_TIMEOUT_MS });
    },
    onMutate: () => setError(null),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["story"] });
      onUploaded?.();
    },
    onError: (failure) => setError(errorCode(failure))
  });

  function pick(file: File | undefined) {
    setError(null);
    if (!file) return;
    if (file.size > MAX_BYTES) return setError("PHOTO_TOO_LARGE");
    if (!ACCEPTED_TYPES.includes(file.type)) return setError("PHOTO_UNSUPPORTED_FORMAT");
    upload.mutate(file);
  }

  return { pick, pending: upload.isPending, error };
}
