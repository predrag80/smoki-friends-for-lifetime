import assert from "node:assert/strict";
import { test } from "node:test";

import { buildFfmpegArgs } from "./ffmpeg.js";

const clips = [
  { still: "/tmp/f0.jpg", overlay: "/tmp/t0.png", durationMs: 4200, zoom: true },
  { still: "/tmp/f1.jpg", overlay: "/tmp/t1.png", durationMs: 4200, zoom: true },
  { still: "/tmp/end.png", durationMs: 1800, zoom: false }
];

test("each clip is a looped still; all but the last run one crossfade longer", () => {
  const args = buildFfmpegArgs({ clips, output: "/tmp/out.mp4" });
  const durations = args.flatMap((arg, index) => (arg === "-t" && args[index + 2] === "-i" ? [args[index + 1]] : []));
  assert.deepEqual(durations, ["4.650", "4.650", "4.650", "4.650", "1.800"]);
  assert.equal(args.filter((arg) => arg === "-i").length, 5);
});

test("photos zoom slowly, clips crossfade where the next segment starts, and the film has the exact length", () => {
  const args = buildFfmpegArgs({ clips, output: "/tmp/out.mp4" });
  const graph = args[args.indexOf("-filter_complex") + 1]!;
  assert.match(graph, /\[0:v\]scale=2560:1440,zoompan=z='1\+0\.060\*on\/112'/);
  assert.match(graph, /\[base0\]\[1:v\]overlay=0:0/);
  assert.match(graph, /\[clip0\]\[clip1\]xfade=transition=fade:duration=0\.450:offset=4\.200\[fade1\]/);
  assert.match(graph, /\[fade1\]\[clip2\]xfade=transition=fade:duration=0\.450:offset=8\.400\[film\]/);
  assert.match(graph, /\[4:v\]scale=1280:720,fps=24,format=yuv420p/);
  assert.equal(args[args.indexOf("-map") + 1], "[film]");
  assert.equal(args[args.lastIndexOf("-t") + 1], "10.200");
  assert.ok(args.includes("-an"));
  assert.deepEqual(args.slice(-3), ["-movflags", "+faststart", "/tmp/out.mp4"]);
});

test("the 9:16 story version renders at 1080×1920 on a 1.5× zoom canvas", () => {
  const args = buildFfmpegArgs({ clips, output: "/tmp/out.mp4", format: { width: 1080, height: 1920, fps: 24 } });
  const graph = args[args.indexOf("-filter_complex") + 1]!;
  assert.match(graph, /\[0:v\]scale=1620:2880,zoompan=.*s=1080x1920:fps=24/);
  assert.match(graph, /\[4:v\]scale=1080:1920,fps=24/);
});

test("a single clip needs no crossfade; music fades out at the end", () => {
  const args = buildFfmpegArgs({ clips: [clips[2]!], output: "/tmp/out.mp4", music: "/tmp/music.m4a" });
  const graph = args[args.indexOf("-filter_complex") + 1]!;
  assert.doesNotMatch(graph, /xfade/);
  assert.equal(args[args.indexOf("-map") + 1], "[clip0]");
  assert.ok(args.includes("1:a"));
  assert.match(args[args.indexOf("-af") + 1]!, /afade=t=out:st=0\.300:d=1\.500/);
  assert.ok(!args.includes("-an"));
  assert.throws(() => buildFfmpegArgs({ clips: [], output: "/tmp/out.mp4" }));
});
