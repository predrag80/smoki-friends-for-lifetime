import assert from "node:assert/strict";
import { test } from "node:test";

import { addCost, tokenCostMicroUsd, withCostMeter } from "./cost-meter.js";

test("token cost: USD per million tokens is micro-USD per token, thinking is billed as output", () => {
  const prices = { inputPerMillion: 0.3, outputPerMillion: 30 };
  assert.equal(tokenCostMicroUsd({ promptTokenCount: 1000, candidatesTokenCount: 1290 }, prices), 300 + 38_700);
  assert.equal(tokenCostMicroUsd({ promptTokenCount: 10, candidatesTokenCount: 5, thoughtsTokenCount: 5 }, { inputPerMillion: 1, outputPerMillion: 2 }), 30);
  assert.equal(tokenCostMicroUsd(undefined, prices), 0);
});

test("the meter sums the calls of nested async work and reports the total also on failure", async () => {
  let total = -1;
  const result = await withCostMeter(
    async () => {
      addCost(100);
      await Promise.all([Promise.resolve().then(() => addCost(20)), new Promise((resolve) => setTimeout(resolve, 1)).then(() => addCost(3))]);
      return "ok";
    },
    (microUsd) => (total = microUsd)
  );
  assert.equal(result, "ok");
  assert.equal(total, 123);

  await assert.rejects(
    withCostMeter(
      async () => {
        addCost(50);
        throw new Error("boom");
      },
      (microUsd) => (total = microUsd)
    )
  );
  assert.equal(total, 50);
});

test("calls outside a meter and separate meters do not mix", async () => {
  addCost(999);
  const totals: number[] = [];
  await Promise.all([
    withCostMeter(async () => addCost(1), (microUsd) => totals.push(microUsd)),
    withCostMeter(async () => addCost(2), (microUsd) => totals.push(microUsd))
  ]);
  assert.deepEqual(totals.sort(), [1, 2]);
});
