import { FILM_FORMAT, FILM_TIMING } from "@sffl/shared";

/** One segment of the film: a still image (photo or closing card), an optional text overlay and how long it shows. */
export type FilmClip = {
  still: string;
  /** Full-frame transparent PNG drawn on top (not zoomed). */
  overlay?: string;
  durationMs: number;
  /** Slow push-in (photos); the closing card stays still. */
  zoom: boolean;
};

const ZOOM_END = 1.06;
/**
 * Photos are zoomed on a larger canvas so the push-in stays smooth (zoompan moves in whole pixels): 2× for 16:9,
 * 1.5× for the much larger 9:16 frame to keep rendering fast.
 */
function zoomCanvas(width: number, height: number): number {
  return height > width ? 1.5 : 2;
}

const seconds = (ms: number) => (ms / 1000).toFixed(3);

/**
 * ffmpeg arguments for the montage: each clip is a looped still (with a slow zoom for photos and its text overlay),
 * clips are joined with crossfades, H.264 in MP4 with the index at the start so playback can begin before the file
 * is fully loaded. Each clip but the last runs one crossfade longer, so every segment is fully visible for its own
 * duration and the film lasts exactly the sum of the durations.
 */
export function buildFfmpegArgs(input: {
  clips: FilmClip[];
  output: string;
  music?: string;
  threads?: number;
  /** Output size (16:9 by default; 9:16 for the story version). */
  format?: { width: number; height: number; fps: number };
}): string[] {
  const { width, height, fps } = input.format ?? FILM_FORMAT;
  const canvas = zoomCanvas(width, height);
  const crossfade = FILM_TIMING.crossfadeMs;
  const clips = input.clips;
  if (clips.length === 0) throw new Error("A film needs at least one clip");

  const args: string[] = ["-hide_banner", "-loglevel", "error", "-y"];
  const filters: string[] = [];
  let inputIndex = 0;
  const totalMs = clips.reduce((sum, clip) => sum + clip.durationMs, 0);

  clips.forEach((clip, index) => {
    const lengthMs = clip.durationMs + (index < clips.length - 1 ? crossfade : 0);
    const frames = Math.max(1, Math.round((lengthMs / 1000) * fps));
    args.push("-loop", "1", "-framerate", String(fps), "-t", seconds(lengthMs), "-i", clip.still);
    const stillInput = inputIndex++;
    const base = clip.zoom
      ? `[${stillInput}:v]scale=${Math.round(width * canvas)}:${Math.round(height * canvas)},` +
        `zoompan=z='1+${(ZOOM_END - 1).toFixed(3)}*on/${frames}':x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':d=1:s=${width}x${height}:fps=${fps}`
      : `[${stillInput}:v]scale=${width}:${height},fps=${fps}`;
    if (clip.overlay) {
      args.push("-loop", "1", "-framerate", String(fps), "-t", seconds(lengthMs), "-i", clip.overlay);
      const overlayInput = inputIndex++;
      filters.push(`${base}[base${index}]`);
      filters.push(`[base${index}][${overlayInput}:v]overlay=0:0:format=auto,format=yuv420p,setsar=1,trim=duration=${seconds(lengthMs)},setpts=PTS-STARTPTS[clip${index}]`);
    } else {
      filters.push(`${base},format=yuv420p,setsar=1,trim=duration=${seconds(lengthMs)},setpts=PTS-STARTPTS[clip${index}]`);
    }
  });

  // Crossfade each clip into the next one; the offset is where the next segment starts.
  let previous = "clip0";
  let offsetMs = 0;
  for (let index = 1; index < clips.length; index += 1) {
    offsetMs += clips[index - 1]!.durationMs;
    const label = index === clips.length - 1 ? "film" : `fade${index}`;
    filters.push(
      `[${previous}][clip${index}]xfade=transition=fade:duration=${seconds(crossfade)}:offset=${seconds(offsetMs)}[${label}]`
    );
    previous = label;
  }
  const videoLabel = clips.length === 1 ? "clip0" : "film";

  if (input.music) args.push("-i", input.music);
  args.push("-filter_complex", filters.join(";"), "-map", `[${videoLabel}]`);
  if (input.music) {
    const fadeOutMs = 1500;
    args.push(
      "-map",
      `${inputIndex}:a`,
      "-af",
      `afade=t=out:st=${seconds(Math.max(0, totalMs - fadeOutMs))}:d=${seconds(fadeOutMs)}`,
      "-c:a",
      "aac",
      "-b:a",
      "128k"
    );
  } else {
    args.push("-an");
  }
  args.push(
    "-t",
    seconds(totalMs),
    "-c:v",
    "libx264",
    "-preset",
    "veryfast",
    "-crf",
    "22",
    "-pix_fmt",
    "yuv420p",
    "-r",
    String(fps),
    "-threads",
    String(input.threads ?? 2),
    "-movflags",
    "+faststart",
    input.output
  );
  return args;
}
