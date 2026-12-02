import assert from "node:assert/strict";
import { test } from "node:test";

import ExcelJS from "exceljs";

import { isAdmin } from "./access.js";
import { buildReportPdf } from "./pdf.js";
import { buildAdminReport, type ReportInput } from "./report.js";
import { buildReportWorkbook } from "./xlsx.js";

const funnel = { REGISTERED: 10, VERIFIED: 8, PHOTO: 7, STORY: 6, GENERATED: 6, COMPLETE: 4, FILM: 4, SHARED: 2, LINK: 1 };

function input(overrides: Partial<ReportInput> = {}): ReportInput {
  return {
    range: { from: "2026-12-01", to: "2026-12-03" },
    timeZone: "Europe/Belgrade",
    now: new Date("2026-12-03T12:00:00Z"),
    stats: [
      { metric: "user.registered", dimension: "SRB", value: 7 },
      { metric: "user.registered", dimension: "HRV", value: 3 },
      { metric: "story.created", dimension: "MUSIC", value: 5 },
      { metric: "story.created", dimension: "SURPRISE", value: 1 },
      { metric: "photo.generated", dimension: "YESTERDAY", value: 6 },
      { metric: "photo.generated", dimension: "TODAY", value: 6 },
      { metric: "photo.failed", dimension: "BLOCKED", value: 3 },
      { metric: "photo.second_candidate", dimension: "", value: 3 },
      { metric: "photo.qa_failed", dimension: "HANDS", value: 2 },
      { metric: "photo.duration_ms", dimension: "TODAY", value: 240_000 },
      { metric: "film.rendered", dimension: "STORY", value: 4 },
      { metric: "film.failed", dimension: "STORY", value: 1 },
      { metric: "film.failed", dimension: "VERTICAL", value: 5 },
      { metric: "invite.sent", dimension: "EMAIL", value: 4 },
      { metric: "invite.accepted", dimension: "", value: 1 },
      { metric: "cost.micro_usd", dimension: "PHOTO", value: 600_000 },
      { metric: "cost.micro_usd", dimension: "UPLOAD", value: 20_000 },
      { metric: "limit.reached", dimension: "STORY_LIMIT_REACHED", value: 2 }
    ],
    daily: [
      { day: "2026-12-01", metric: "user.registered", value: 4 },
      { day: "2026-12-03", metric: "user.registered", value: 6 },
      { day: "2026-12-03", metric: "cost.micro_usd", value: 620_000 },
      { day: "2026-12-03", metric: "photo.generated", value: 12 }
    ],
    funnel,
    cohort: { locales: [{ key: "sr", value: 8 }, { key: "de", value: 2 }], ages: [13, 16, 30, 31, 70] },
    activeUsers: 5,
    queue: { queued: 1, inProgress: 2, oldestQueuedMinutes: 3, failedLast24h: 0, avgWaitSeconds: 12 },
    ...overrides
  };
}

test("totals, rates and costs come from the daily counters", () => {
  const report = buildAdminReport(input());
  assert.equal(report.totals.registered, 10);
  assert.equal(report.totals.photosGenerated, 12);
  assert.equal(report.totals.costMicroUsd, 620_000);
  assert.equal(report.rates.photoSuccess, 12 / 15);
  // The failed 9:16 versions do not count against the films.
  assert.equal(report.rates.filmSuccess, 4 / 5);
  assert.equal(report.rates.qaFirstPass, 9 / 12);
  assert.equal(report.rates.inviteAcceptance, 0.25);
  assert.equal(report.rates.sharedPhotoSuccess, null);
  assert.equal(report.costs.perPhotoMicroUsd, 50_000);
  assert.equal(report.costs.perActiveUserMicroUsd, 124_000);
  assert.deepEqual(report.costs.byType, [
    { key: "PHOTO", value: 600_000 },
    { key: "UPLOAD", value: 20_000 }
  ]);
  assert.equal(report.photoDurationMs, 20_000);
});

test("every day of the range is in the daily table, also days without numbers", () => {
  const report = buildAdminReport(input());
  assert.deepEqual(
    report.daily.map((day) => [day.day, day.registered, day.photos, day.costMicroUsd]),
    [
      ["2026-12-01", 4, 0, 0],
      ["2026-12-02", 0, 0, 0],
      ["2026-12-03", 6, 12, 620_000]
    ]
  );
});

test("breakdowns: biggest first, age groups in their order, funnel in step order", () => {
  const report = buildAdminReport(input());
  assert.deepEqual(report.breakdowns.markets, [
    { key: "SRB", value: 7 },
    { key: "HRV", value: 3 }
  ]);
  assert.deepEqual(report.breakdowns.moments.map((item) => item.key), ["MUSIC", "SURPRISE"]);
  assert.deepEqual(
    report.breakdowns.ageGroups.map((item) => `${item.key}:${item.value}`),
    ["12-14:1", "15-17:1", "18-24:0", "25-34:2", "35-44:0", "45-54:0", "55+:1"]
  );
  assert.deepEqual(report.breakdowns.limits, [{ key: "STORY_LIMIT_REACHED", value: 2 }]);
  assert.deepEqual(report.breakdowns.reminders, []);
  assert.deepEqual(report.funnel.map((step) => step.users), [10, 8, 7, 6, 6, 4, 4, 2, 1]);
});

test("an empty range gives zeros and no rates", () => {
  const report = buildAdminReport(input({ stats: [], daily: [], activeUsers: 0 }));
  assert.equal(report.totals.registered, 0);
  assert.equal(report.rates.photoSuccess, null);
  assert.equal(report.costs.perPhotoMicroUsd, null);
  assert.equal(report.costs.perActiveUserMicroUsd, null);
  assert.equal(report.photoDurationMs, null);
});

test("only verified, active accounts on the admin list are admins", () => {
  const admins = new Set(["admin@example.com"]);
  const verified = new Date();
  assert.equal(isAdmin({ email: "Admin@example.com", emailVerifiedAt: verified, deletedAt: null }, admins), true);
  assert.equal(isAdmin({ email: "admin@example.com", emailVerifiedAt: null, deletedAt: null }, admins), false);
  assert.equal(isAdmin({ email: "admin@example.com", emailVerifiedAt: verified, deletedAt: verified }, admins), false);
  assert.equal(isAdmin({ email: "user@example.com", emailVerifiedAt: verified, deletedAt: null }, admins), false);
  assert.equal(isAdmin(null, admins), false);
  assert.equal(isAdmin({ email: "admin@example.com", emailVerifiedAt: verified, deletedAt: null }, new Set()), false);
});

test("the Excel file has the report sheets with numbers, not text", async () => {
  const file = await buildReportWorkbook(buildAdminReport(input()));
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.load(file as unknown as ArrayBuffer);
  assert.deepEqual(
    workbook.worksheets.map((sheet) => sheet.name),
    ["Pregled", "Po danima", "Funnel", "Raspodela", "Troškovi"]
  );
  const days = workbook.getWorksheet("Po danima")!;
  assert.equal(days.getRow(4).getCell(1).value, "03.12.2026.");
  assert.equal(days.getRow(4).getCell(4).value, 12);
  assert.equal(days.getRow(4).getCell(7).value, 0.62);
  const funnelSheet = workbook.getWorksheet("Funnel")!;
  assert.equal(funnelSheet.getRow(3).getCell(1).value, "Potvrdili email");
  assert.equal(funnelSheet.getRow(3).getCell(3).value, 0.8);
});

test("the PDF is an A4 document with the Nunito font embedded (Serbian letters)", async () => {
  const pdf = await buildReportPdf(buildAdminReport(input()));
  const text = pdf.toString("latin1");
  assert.equal(text.slice(0, 5), "%PDF-");
  assert.match(text, /\/FontName \/[A-Z]{6}\+Nunito-(Regular|Bold|Black)/);
  assert.match(text, /\/MediaBox \[0 0 595\.28 841\.89\]/);
});
