import assert from "node:assert/strict";
import { test } from "node:test";

import { adminValueLabel, formatCount, formatDay, formatShare, formatUsd } from "./admin.js";

test("report numbers use Serbian formatting", () => {
  assert.equal(formatCount(1234567), "1.234.567");
  assert.equal(formatUsd(12_345_678), "12,35 USD");
  assert.equal(formatUsd(41_234), "0,0412 USD");
  assert.equal(formatUsd(0), "0,00 USD");
  assert.equal(formatUsd(null), "—");
  assert.equal(formatShare(0.756), "75,6 %");
  assert.equal(formatShare(null), "—");
  assert.equal(formatDay("2026-12-02"), "02.12.2026.");
});

test("codes get Serbian names, unknown codes stay as they are", () => {
  assert.equal(adminValueLabel("SRB"), "Srbija");
  assert.equal(adminValueLabel("YESTERDAY"), "Juče");
  assert.equal(adminValueLabel("TIMEOUT"), "Isteklo vreme");
  assert.equal(adminValueLabel("MOCK_FAILURE"), "MOCK_FAILURE");
  assert.equal(adminValueLabel(""), "—");
});
