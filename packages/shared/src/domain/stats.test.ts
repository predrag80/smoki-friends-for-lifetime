import assert from "node:assert/strict";
import { test } from "node:test";

import { addDays, ageGroupOf, dayInZone, listDays, parseStatsRange, rangeLength, rate, zonedDayStart } from "./stats.js";

test("ranges: default is the last 30 days, the end is today, at most 366 days", () => {
  assert.deepEqual(parseStatsRange({}, "2026-12-02"), { range: { from: "2026-11-03", to: "2026-12-02" } });
  assert.deepEqual(parseStatsRange({ to: "2026-11-30" }, "2026-12-02"), { range: { from: "2026-11-01", to: "2026-11-30" } });
  assert.deepEqual(parseStatsRange({ from: "2026-12-02", to: "2026-12-02" }, "2026-12-02"), { range: { from: "2026-12-02", to: "2026-12-02" } });
  assert.deepEqual(parseStatsRange({ from: "2026-12-03", to: "2026-12-02" }, "2026-12-02"), { error: "INVALID_RANGE" });
  assert.deepEqual(parseStatsRange({ from: "2026-02-30" }, "2026-12-02"), { error: "INVALID_RANGE" });
  assert.deepEqual(parseStatsRange({ from: "2025-01-01", to: "2026-12-02" }, "2026-12-02"), { error: "RANGE_TOO_LONG" });
  assert.equal(rangeLength({ from: "2026-12-01", to: "2027-01-31" }), 62);
});

test("days: lists and arithmetic across months and years", () => {
  assert.equal(addDays("2026-12-31", 1), "2027-01-01");
  assert.equal(addDays("2027-03-01", -1), "2027-02-28");
  assert.deepEqual(listDays({ from: "2026-12-30", to: "2027-01-02" }), ["2026-12-30", "2026-12-31", "2027-01-01", "2027-01-02"]);
});

test("a Belgrade day starts at 23:00 UTC in winter and 22:00 UTC in summer", () => {
  const zone = "Europe/Belgrade";
  assert.equal(zonedDayStart("2027-01-15", zone).toISOString(), "2027-01-14T23:00:00.000Z");
  assert.equal(zonedDayStart("2027-07-15", zone).toISOString(), "2027-07-14T22:00:00.000Z");
  // Daylight saving starts on 28 March 2027 at 02:00; the day still starts at midnight winter time.
  assert.equal(zonedDayStart("2027-03-28", zone).toISOString(), "2027-03-27T23:00:00.000Z");
  assert.equal(zonedDayStart("2027-03-29", zone).toISOString(), "2027-03-28T22:00:00.000Z");
  assert.equal(zonedDayStart("2027-10-31", zone).toISOString(), "2027-10-30T22:00:00.000Z");
  assert.equal(zonedDayStart("2027-11-01", zone).toISOString(), "2027-10-31T23:00:00.000Z");
  assert.equal(dayInZone(new Date("2027-07-14T22:30:00Z"), zone), "2027-07-15");
});

test("age groups and rates", () => {
  assert.deepEqual([12, 14, 15, 17, 18, 24, 25, 44, 54, 55, 90].map(ageGroupOf), [
    "12-14",
    "12-14",
    "15-17",
    "15-17",
    "18-24",
    "18-24",
    "25-34",
    "35-44",
    "45-54",
    "55+",
    "55+"
  ]);
  assert.equal(rate(3, 4), 0.75);
  assert.equal(rate(0, 0), null);
});
