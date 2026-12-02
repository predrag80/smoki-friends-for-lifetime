import { AsyncLocalStorage } from "node:async_hooks";

/** Token counts the Gemini API reports for one call (`usageMetadata`). */
export type TokenUsage = {
  promptTokenCount?: number;
  candidatesTokenCount?: number;
  thoughtsTokenCount?: number;
};

/** Prices in USD per million tokens (configuration: AI_PRICE_*). */
export type TokenPrices = { inputPerMillion: number; outputPerMillion: number };

/**
 * Cost of one call in micro-USD. A price in USD per million tokens is the same number in micro-USD per token.
 * Thinking tokens are billed as output.
 */
export function tokenCostMicroUsd(usage: TokenUsage | undefined, prices: TokenPrices): number {
  if (!usage) return 0;
  const input = usage.promptTokenCount ?? 0;
  const output = (usage.candidatesTokenCount ?? 0) + (usage.thoughtsTokenCount ?? 0);
  return Math.round(input * prices.inputPerMillion + output * prices.outputPerMillion);
}

type Meter = { microUsd: number };
const meters = new AsyncLocalStorage<Meter>();

/** Adds the cost of an AI call to the meter of the running job or request (no meter: ignored). */
export function addCost(microUsd: number): void {
  const meter = meters.getStore();
  if (meter && Number.isFinite(microUsd) && microUsd > 0) meter.microUsd += microUsd;
}

/**
 * Runs `fn` with a cost meter: every AI call made inside it (also in nested async work) adds its cost. `done` gets
 * the total, also when `fn` fails (the calls that were made are billed anyway).
 */
export async function withCostMeter<T>(fn: () => Promise<T>, done: (microUsd: number) => unknown): Promise<T> {
  const meter: Meter = { microUsd: 0 };
  try {
    return await meters.run(meter, fn);
  } finally {
    await Promise.resolve(done(meter.microUsd)).catch(() => undefined);
  }
}
