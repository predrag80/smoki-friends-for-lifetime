import { smokiMoments, type SmokiMoment } from "@sffl/shared";

/** `?moment=MUSIC` from the URL, or null when missing or unknown. */
export function parseMomentParam(value: string | undefined): SmokiMoment | null {
  return value && (smokiMoments as readonly string[]).includes(value) ? (value as SmokiMoment) : null;
}
