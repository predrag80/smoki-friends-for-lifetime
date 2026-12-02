import assert from "node:assert/strict";
import { test } from "node:test";

import { isLimitCode } from "./stats.js";

test("limit codes are counted as reached limits, other rejections are not", () => {
  for (const code of ["STORY_LIMIT_REACHED", "DAILY_LIMIT_REACHED", "MASTER_FILM_LIMIT_REACHED", "INVITE_LIMIT_REACHED", "AI_DAILY_CAP_REACHED"]) {
    assert.equal(isLimitCode(code), true, code);
  }
  for (const code of ["NOT_READY", "GENERATION_IN_PROGRESS", "NO_FACE", "LIMIT"]) assert.equal(isLimitCode(code), false, code);
});
