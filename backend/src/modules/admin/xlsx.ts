import { adminBreakdownKeys, adminLabels, adminTotalKeys, adminValueLabel, formatDay, rate, type AdminReport } from "@sffl/shared";
import ExcelJS from "exceljs";

const USD = '#,##0.00 "USD"';
const USD_SMALL = '#,##0.0000 "USD"';
const COUNT = "#,##0";
const SHARE = "0.0%";
const RED = "FFE30613";

const usd = (microUsd: number | null) => (microUsd === null ? null : microUsd / 1_000_000);

function titleRow(sheet: ExcelJS.Worksheet, text: string) {
  const row = sheet.addRow([text]);
  row.font = { bold: true, size: 13, color: { argb: RED } };
  return row;
}

function headerRow(sheet: ExcelJS.Worksheet, values: string[]) {
  const row = sheet.addRow(values);
  row.font = { bold: true };
  row.eachCell((cell) => {
    cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFF3F0EA" } };
    cell.border = { bottom: { style: "thin", color: { argb: "FFBBBBBB" } } };
  });
  return row;
}

function valueRow(sheet: ExcelJS.Worksheet, label: string, value: number | null, format: string) {
  const row = sheet.addRow([label, value ?? "—"]);
  if (value !== null) row.getCell(2).numFmt = format;
  return row;
}

/** The report as an Excel workbook (overview, days, funnel, breakdowns, costs). */
export async function buildReportWorkbook(report: AdminReport): Promise<Buffer> {
  const workbook = new ExcelJS.Workbook();
  workbook.creator = "Smoki Friend for a Lifetime";
  workbook.created = new Date(report.generatedAt);
  const period = `${formatDay(report.range.from)} – ${formatDay(report.range.to)} (${report.timeZone})`;

  // Pregled
  const overview = workbook.addWorksheet("Pregled");
  overview.columns = [{ width: 52 }, { width: 20 }];
  overview.addRow([adminLabels.title]).font = { bold: true, size: 16 };
  overview.addRow([`Period: ${period}`]);
  overview.addRow([`Napravljeno: ${new Date(report.generatedAt).toISOString().replace("T", " ").slice(0, 16)} UTC`]);
  overview.addRow([]);
  titleRow(overview, "Ukupno u periodu");
  for (const key of adminTotalKeys) {
    if (key === "costMicroUsd") valueRow(overview, adminLabels.totals[key], usd(report.totals[key]), USD);
    else valueRow(overview, adminLabels.totals[key], report.totals[key], COUNT);
  }
  overview.addRow([]);
  titleRow(overview, "Stope");
  for (const [key, label] of Object.entries(adminLabels.rates)) {
    valueRow(overview, label, report.rates[key as keyof AdminReport["rates"]], SHARE);
  }
  valueRow(overview, adminLabels.photoDuration, report.photoDurationMs === null ? null : report.photoDurationMs / 1000, "0.0");
  overview.addRow([]);
  titleRow(overview, adminLabels.costs.title);
  valueRow(overview, adminLabels.costs.total, usd(report.costs.totalMicroUsd), USD);
  valueRow(overview, adminLabels.costs.perPhoto, usd(report.costs.perPhotoMicroUsd), USD_SMALL);
  valueRow(overview, adminLabels.costs.activeUsers, report.costs.activeUsers, COUNT);
  valueRow(overview, adminLabels.costs.perActiveUser, usd(report.costs.perActiveUserMicroUsd), USD_SMALL);
  overview.addRow([]);
  titleRow(overview, adminLabels.queue.title);
  valueRow(overview, adminLabels.queue.queued, report.queue.queued, COUNT);
  valueRow(overview, adminLabels.queue.inProgress, report.queue.inProgress, COUNT);
  valueRow(overview, adminLabels.queue.oldestQueuedMinutes, report.queue.oldestQueuedMinutes, COUNT);
  valueRow(overview, adminLabels.queue.failedLast24h, report.queue.failedLast24h, COUNT);
  valueRow(overview, adminLabels.queue.avgWaitSeconds, report.queue.avgWaitSeconds, COUNT);
  overview.addRow([]);
  titleRow(overview, "Napomene");
  for (const note of Object.values(adminLabels.notes)) overview.addRow([note]).font = { italic: true, color: { argb: "FF666666" } };

  // Po danima
  const days = workbook.addWorksheet("Po danima", { views: [{ state: "frozen", ySplit: 1 }] });
  const d = adminLabels.daily;
  days.columns = [{ width: 14 }, { width: 14 }, { width: 10 }, { width: 15 }, { width: 11 }, { width: 10 }, { width: 17 }];
  headerRow(days, [d.day, d.registered, d.stories, d.photos, d.photosFailed, d.films, d.costMicroUsd]);
  for (const day of report.daily) {
    const row = days.addRow([formatDay(day.day), day.registered, day.stories, day.photos, day.photosFailed, day.films, usd(day.costMicroUsd)]);
    row.getCell(7).numFmt = "#,##0.00";
  }
  const sum = (pick: (day: AdminReport["daily"][number]) => number) => report.daily.reduce((total, day) => total + pick(day), 0);
  const totalRow = days.addRow([
    "Ukupno",
    sum((day) => day.registered),
    sum((day) => day.stories),
    sum((day) => day.photos),
    sum((day) => day.photosFailed),
    sum((day) => day.films),
    usd(sum((day) => day.costMicroUsd))
  ]);
  totalRow.font = { bold: true };
  totalRow.getCell(7).numFmt = "#,##0.00";

  // Funnel
  const funnel = workbook.addWorksheet("Funnel");
  funnel.columns = [{ width: 32 }, { width: 12 }, { width: 18 }, { width: 22 }];
  headerRow(funnel, ["Korak", "Korisnika", "% registrovanih", "% prethodnog koraka"]);
  const registered = report.funnel[0]?.users ?? 0;
  report.funnel.forEach((step, index) => {
    const previous = index > 0 ? report.funnel[index - 1]!.users : step.users;
    const row = funnel.addRow([adminLabels.funnel[step.step], step.users, rate(step.users, registered) ?? "—", rate(step.users, previous) ?? "—"]);
    row.getCell(3).numFmt = SHARE;
    row.getCell(4).numFmt = SHARE;
  });
  funnel.addRow([]);
  funnel.addRow([`${adminLabels.notes.funnelShare} ${adminLabels.notes.cohort}`]).font = { italic: true, color: { argb: "FF666666" } };

  // Raspodela
  const breakdowns = workbook.addWorksheet("Raspodela");
  breakdowns.columns = [{ width: 40 }, { width: 12 }, { width: 10 }];
  for (const key of adminBreakdownKeys) {
    const counts = report.breakdowns[key];
    titleRow(breakdowns, adminLabels.breakdowns[key]);
    if (counts.length === 0) {
      breakdowns.addRow(["Nema podataka u periodu"]).font = { italic: true, color: { argb: "FF666666" } };
    } else {
      const whole = counts.reduce((total, item) => total + item.value, 0);
      for (const item of counts) {
        const row = breakdowns.addRow([adminValueLabel(item.key), item.value, rate(item.value, whole) ?? "—"]);
        row.getCell(2).numFmt = COUNT;
        row.getCell(3).numFmt = SHARE;
      }
    }
    breakdowns.addRow([]);
  }

  // Troškovi
  const costs = workbook.addWorksheet("Troškovi");
  costs.columns = [{ width: 32 }, { width: 18 }, { width: 10 }];
  headerRow(costs, [adminLabels.costs.byType, "USD", "Udeo"]);
  for (const item of report.costs.byType) {
    const row = costs.addRow([adminValueLabel(item.key), usd(item.value), rate(item.value, report.costs.totalMicroUsd) ?? "—"]);
    row.getCell(2).numFmt = "#,##0.0000";
    row.getCell(3).numFmt = SHARE;
  }
  const costTotal = costs.addRow([adminLabels.costs.total, usd(report.costs.totalMicroUsd)]);
  costTotal.font = { bold: true };
  costTotal.getCell(2).numFmt = "#,##0.0000";
  costs.addRow([]);
  costs.addRow([adminLabels.notes.cost]).font = { italic: true, color: { argb: "FF666666" } };

  return Buffer.from(await workbook.xlsx.writeBuffer());
}
