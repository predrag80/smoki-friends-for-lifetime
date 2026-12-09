/**
 * While something is being made: every 3 s for the first minute (a photo usually takes less), then every 10 s, so a
 * long queue at launch does not multiply the load. `pendingForMs` is how long this screen has been waiting.
 */
export function pollInterval(generating: boolean, pendingForMs: number): number | false {
  if (!generating) return false;
  return pendingForMs < 60_000 ? 3000 : 10000;
}
