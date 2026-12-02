import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";

import {
  adminBreakdownKeys,
  adminLabels,
  adminValueLabel,
  formatCount,
  formatDay,
  formatShare,
  formatUsd,
  rate,
  type AdminReport,
  type AdminTotalKey
} from "@sffl/shared";
import PDFDocument from "pdfkit";

/** Brand assets shipped with the backend (Nunito: SIL Open Font License, see assets/fonts/OFL.txt). */
const ASSETS = fileURLToPath(new URL("../../../assets/", import.meta.url));
const FONTS = { regular: `${ASSETS}fonts/Nunito-Regular.ttf`, bold: `${ASSETS}fonts/Nunito-Bold.ttf`, black: `${ASSETS}fonts/Nunito-Black.ttf` };
const LOGO = `${ASSETS}film/smoki-logo.png`;

const RED = "#e30613";
const INK = "#1d1d1b";
const MUTED = "#6b6b6b";
const LINE = "#dddddd";
const PANEL = "#f6f3ee";
const MARGIN = 44;

type Doc = PDFKit.PDFDocument;
type Column = { title: string; width: number; align?: "left" | "right" };

const contentWidth = (doc: Doc) => doc.page.width - MARGIN * 2;
const bottom = (doc: Doc) => doc.page.height - MARGIN - 18;

function ensureSpace(doc: Doc, height: number) {
  if (doc.y + height > bottom(doc)) doc.addPage();
}

function heading(doc: Doc, text: string) {
  ensureSpace(doc, 60);
  doc.moveDown(0.8);
  doc.font("black").fontSize(13).fillColor(RED).text(text.toUpperCase(), MARGIN, doc.y, { characterSpacing: 0.4 });
  doc.moveDown(0.35);
}

function note(doc: Doc, text: string) {
  ensureSpace(doc, 20);
  doc.font("regular").fontSize(8.5).fillColor(MUTED).text(text, MARGIN, doc.y, { width: contentWidth(doc) });
}

/** Key numbers as cards, three per row. */
function cards(doc: Doc, items: { label: string; value: string }[]) {
  const columns = 3;
  const gap = 8;
  const width = (contentWidth(doc) - gap * (columns - 1)) / columns;
  const height = 46;
  for (let index = 0; index < items.length; index += columns) {
    ensureSpace(doc, height + gap);
    const top = doc.y;
    items.slice(index, index + columns).forEach((item, column) => {
      const left = MARGIN + column * (width + gap);
      doc.roundedRect(left, top, width, height, 6).fill(PANEL);
      doc.font("regular").fontSize(8).fillColor(MUTED).text(item.label, left + 9, top + 7, { width: width - 18, lineBreak: false, ellipsis: true });
      doc.font("black").fontSize(15).fillColor(INK).text(item.value, left + 9, top + 21, { width: width - 18, lineBreak: false });
    });
    doc.x = MARGIN;
    doc.y = top + height + gap;
  }
}

/** A table that continues on the next page with its header repeated. */
function table(doc: Doc, columns: Column[], rows: string[][], options: { boldLast?: boolean } = {}) {
  const rowHeight = 16;
  const drawHeader = () => {
    const top = doc.y;
    doc.rect(MARGIN, top, contentWidth(doc), rowHeight).fill(PANEL);
    let left = MARGIN;
    for (const column of columns) {
      doc.font("bold").fontSize(8.5).fillColor(INK).text(column.title, left + 5, top + 4, { width: column.width - 10, align: column.align ?? "left", lineBreak: false });
      left += column.width;
    }
    doc.y = top + rowHeight;
  };
  const hasHeader = columns.some((column) => column.title !== "");
  ensureSpace(doc, rowHeight * 3);
  if (hasHeader) drawHeader();
  rows.forEach((row, index) => {
    if (doc.y + rowHeight > bottom(doc)) {
      doc.addPage();
      if (hasHeader) drawHeader();
    }
    const top = doc.y;
    const last = options.boldLast && index === rows.length - 1;
    let left = MARGIN;
    row.forEach((cell, cellIndex) => {
      const column = columns[cellIndex]!;
      doc.font(last ? "bold" : "regular").fontSize(8.5).fillColor(INK).text(cell, left + 5, top + 4, { width: column.width - 10, align: column.align ?? "left", lineBreak: false, ellipsis: true });
      left += column.width;
    });
    doc.moveTo(MARGIN, top + rowHeight).lineTo(MARGIN + contentWidth(doc), top + rowHeight).lineWidth(0.5).strokeColor(LINE).stroke();
    doc.y = top + rowHeight;
  });
  doc.x = MARGIN;
  doc.y += 4;
}

/** Funnel steps with bars relative to the first step. */
function funnel(doc: Doc, report: AdminReport) {
  const first = report.funnel[0]?.users ?? 0;
  const labelWidth = 170;
  const valueWidth = 90;
  const barWidth = contentWidth(doc) - labelWidth - valueWidth;
  for (const [index, step] of report.funnel.entries()) {
    ensureSpace(doc, 20);
    const top = doc.y;
    const previous = index > 0 ? report.funnel[index - 1]!.users : step.users;
    doc.font("regular").fontSize(9).fillColor(INK).text(adminLabels.funnel[step.step], MARGIN, top + 3, { width: labelWidth - 8, lineBreak: false });
    doc.rect(MARGIN + labelWidth, top + 3, barWidth, 11).fill(PANEL);
    const share = rate(step.users, first) ?? 0;
    if (share > 0) doc.rect(MARGIN + labelWidth, top + 3, Math.max(2, barWidth * share), 11).fill(RED);
    const text = index === 0 ? formatCount(step.users) : `${formatCount(step.users)} · ${formatShare(rate(step.users, previous))}`;
    doc.font("bold").fontSize(9).fillColor(INK).text(text, MARGIN + labelWidth + barWidth + 6, top + 3, { width: valueWidth - 6, align: "right", lineBreak: false });
    doc.y = top + 18;
  }
  doc.x = MARGIN;
}

function totalValue(report: AdminReport, key: AdminTotalKey): string {
  return key === "costMicroUsd" ? formatUsd(report.totals[key]) : formatCount(report.totals[key]);
}

/** The report as an A4 PDF for printing or downloading. */
export async function buildReportPdf(report: AdminReport): Promise<Buffer> {
  const doc = new PDFDocument({
    size: "A4",
    margins: { top: MARGIN, bottom: MARGIN, left: MARGIN, right: MARGIN },
    bufferPages: true,
    info: { Title: adminLabels.title, Author: "Smoki Friend for a Lifetime" }
  });
  doc.registerFont("regular", FONTS.regular);
  doc.registerFont("bold", FONTS.bold);
  doc.registerFont("black", FONTS.black);
  const chunks: Buffer[] = [];
  doc.on("data", (chunk: Buffer) => chunks.push(chunk));
  const done = new Promise<Buffer>((resolve, reject) => {
    doc.on("end", () => resolve(Buffer.concat(chunks)));
    doc.on("error", reject);
  });

  // Header
  if (existsSync(LOGO)) doc.image(LOGO, doc.page.width - MARGIN - 90, MARGIN - 6, { fit: [90, 40], align: "right" });
  doc.font("black").fontSize(19).fillColor(INK).text("Statistika", MARGIN, MARGIN, { width: contentWidth(doc) - 100 });
  doc.font("bold").fontSize(10).fillColor(RED).text("FRIEND FOR A LIFETIME", { characterSpacing: 0.6 });
  doc.moveDown(0.3);
  doc.font("regular").fontSize(9.5).fillColor(MUTED)
    .text(`Period: ${formatDay(report.range.from)} – ${formatDay(report.range.to)} (${report.timeZone})`)
    .text(`Napravljeno: ${new Date(report.generatedAt).toISOString().replace("T", " ").slice(0, 16)} UTC`);

  heading(doc, "Ključni brojevi");
  cards(doc, [
    { label: adminLabels.totals.registered, value: totalValue(report, "registered") },
    { label: adminLabels.totals.storiesCreated, value: totalValue(report, "storiesCreated") },
    { label: adminLabels.totals.photosGenerated, value: totalValue(report, "photosGenerated") },
    { label: adminLabels.totals.filmsRendered, value: totalValue(report, "filmsRendered") },
    { label: adminLabels.totals.sharedPhotosGenerated, value: totalValue(report, "sharedPhotosGenerated") },
    { label: adminLabels.totals.costMicroUsd, value: totalValue(report, "costMicroUsd") },
    { label: adminLabels.rates.photoSuccess, value: formatShare(report.rates.photoSuccess) },
    { label: adminLabels.rates.qaFirstPass, value: formatShare(report.rates.qaFirstPass) },
    { label: adminLabels.costs.perPhoto.split(" (")[0]!, value: formatUsd(report.costs.perPhotoMicroUsd) }
  ]);

  heading(doc, "Funnel");
  funnel(doc, report);
  note(doc, `${adminLabels.notes.funnelShare} ${adminLabels.notes.cohort}`);

  heading(doc, "Ukupno u periodu");
  const half = Math.ceil(Object.keys(adminLabels.totals).length / 2);
  const totals = Object.entries(adminLabels.totals).map(([key, label]) => [label, totalValue(report, key as AdminTotalKey)]);
  const width = contentWidth(doc);
  table(
    doc,
    [
      { title: "", width: width * 0.36 },
      { title: "", width: width * 0.14, align: "right" },
      { title: "", width: width * 0.36 },
      { title: "", width: width * 0.14, align: "right" }
    ],
    totals.slice(0, half).map((row, index) => [...row, ...(totals[half + index] ?? ["", ""])])
  );

  heading(doc, "Stope i trajanje");
  table(
    doc,
    [
      { title: "", width: width * 0.7 },
      { title: "", width: width * 0.3, align: "right" }
    ],
    [
      ...Object.entries(adminLabels.rates).map(([key, label]) => [label, formatShare(report.rates[key as keyof AdminReport["rates"]])]),
      [adminLabels.photoDuration, report.photoDurationMs === null ? "—" : (report.photoDurationMs / 1000).toLocaleString("sr-Latn-RS", { maximumFractionDigits: 1 })]
    ]
  );

  heading(doc, adminLabels.costs.title);
  table(
    doc,
    [
      { title: adminLabels.costs.byType, width: width * 0.55 },
      { title: "USD", width: width * 0.25, align: "right" },
      { title: "Udeo", width: width * 0.2, align: "right" }
    ],
    [
      ...report.costs.byType.map((item) => [adminValueLabel(item.key), formatUsd(item.value), formatShare(rate(item.value, report.costs.totalMicroUsd))]),
      [adminLabels.costs.total, formatUsd(report.costs.totalMicroUsd), ""]
    ],
    { boldLast: true }
  );
  doc.moveDown(0.4);
  table(
    doc,
    [
      { title: "", width: width * 0.7 },
      { title: "", width: width * 0.3, align: "right" }
    ],
    [
      [adminLabels.costs.perPhoto, formatUsd(report.costs.perPhotoMicroUsd)],
      [adminLabels.costs.activeUsers, formatCount(report.costs.activeUsers)],
      [adminLabels.costs.perActiveUser, formatUsd(report.costs.perActiveUserMicroUsd)]
    ]
  );
  note(doc, adminLabels.notes.cost);

  heading(doc, "Po danima");
  const d = adminLabels.daily;
  const sum = (pick: (day: AdminReport["daily"][number]) => number) => report.daily.reduce((total, day) => total + pick(day), 0);
  table(
    doc,
    [
      { title: d.day, width: width * 0.16 },
      { title: d.registered, width: width * 0.15, align: "right" },
      { title: d.stories, width: width * 0.11, align: "right" },
      { title: d.photos, width: width * 0.15, align: "right" },
      { title: d.photosFailed, width: width * 0.12, align: "right" },
      { title: d.films, width: width * 0.11, align: "right" },
      { title: "AI trošak", width: width * 0.2, align: "right" }
    ],
    [
      ...report.daily.map((day) => [
        formatDay(day.day),
        formatCount(day.registered),
        formatCount(day.stories),
        formatCount(day.photos),
        formatCount(day.photosFailed),
        formatCount(day.films),
        formatUsd(day.costMicroUsd)
      ]),
      [
        "Ukupno",
        formatCount(sum((day) => day.registered)),
        formatCount(sum((day) => day.stories)),
        formatCount(sum((day) => day.photos)),
        formatCount(sum((day) => day.photosFailed)),
        formatCount(sum((day) => day.films)),
        formatUsd(sum((day) => day.costMicroUsd))
      ]
    ],
    { boldLast: true }
  );

  heading(doc, "Raspodela");
  for (const key of adminBreakdownKeys) {
    const counts = report.breakdowns[key];
    const whole = counts.reduce((total, item) => total + item.value, 0);
    ensureSpace(doc, 50);
    doc.moveDown(0.3);
    doc.font("bold").fontSize(10).fillColor(INK).text(adminLabels.breakdowns[key], MARGIN, doc.y);
    doc.moveDown(0.2);
    if (counts.length === 0) {
      note(doc, "Nema podataka u periodu.");
      continue;
    }
    table(
      doc,
      [
        { title: "", width: width * 0.6 },
        { title: "", width: width * 0.2, align: "right" },
        { title: "", width: width * 0.2, align: "right" }
      ],
      counts.map((item) => [adminValueLabel(item.key), formatCount(item.value), formatShare(rate(item.value, whole))])
    );
  }

  heading(doc, adminLabels.queue.title);
  const q = report.queue;
  const optional = (value: number | null) => (value === null ? "—" : formatCount(value));
  table(
    doc,
    [
      { title: "", width: width * 0.7 },
      { title: "", width: width * 0.3, align: "right" }
    ],
    [
      [adminLabels.queue.queued, formatCount(q.queued)],
      [adminLabels.queue.inProgress, formatCount(q.inProgress)],
      [adminLabels.queue.oldestQueuedMinutes, optional(q.oldestQueuedMinutes)],
      [adminLabels.queue.failedLast24h, formatCount(q.failedLast24h)],
      [adminLabels.queue.avgWaitSeconds, optional(q.avgWaitSeconds)]
    ]
  );

  heading(doc, "Napomene");
  for (const text of Object.values(adminLabels.notes)) {
    note(doc, `• ${text}`);
    doc.moveDown(0.2);
  }

  // Footer on every page (written with the bottom margin off, so pdfkit does not start a new page).
  const range = doc.bufferedPageRange();
  for (let index = range.start; index < range.start + range.count; index += 1) {
    doc.switchToPage(index);
    const margin = doc.page.margins.bottom;
    doc.page.margins.bottom = 0;
    doc.font("regular").fontSize(7.5).fillColor(MUTED).text(
      `Smoki Friend for a Lifetime · statistika ${formatDay(report.range.from)} – ${formatDay(report.range.to)} · strana ${index + 1} od ${range.count}`,
      MARGIN,
      doc.page.height - MARGIN + 8,
      { width: contentWidth(doc), align: "center", lineBreak: false }
    );
    doc.page.margins.bottom = margin;
  }
  doc.end();
  return done;
}
