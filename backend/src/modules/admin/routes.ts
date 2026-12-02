import { dayInZone, parseStatsRange, type AdminReport } from "@sffl/shared";
import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";

import { getEnv } from "../../config/env.js";
import { requireAdmin } from "./access.js";
import { loadReportInput } from "./data.js";
import { buildReportPdf } from "./pdf.js";
import { buildAdminReport } from "./report.js";
import { buildReportWorkbook } from "./xlsx.js";

type RangeQuery = { Querystring: { from?: string; to?: string } };

/** Builds the report of the requested range, or answers 400 for a wrong range. */
async function loadReport(request: FastifyRequest<RangeQuery>, reply: FastifyReply): Promise<AdminReport | null> {
  const timeZone = getEnv().STATS_TIME_ZONE;
  const now = new Date();
  const parsed = parseStatsRange(request.query, dayInZone(now, timeZone));
  if ("error" in parsed) {
    await reply.code(400).send({ error: parsed.error });
    return null;
  }
  return buildAdminReport(await loadReportInput(parsed.range, timeZone, now));
}

const fileName = (report: AdminReport, extension: string) => `smoki-statistika-${report.range.from}_${report.range.to}.${extension}`;

/** Admin statistics (phase 8): only for ADMIN_EMAILS; aggregated numbers as JSON, Excel and PDF. */
export async function adminRoutes(app: FastifyInstance) {
  app.addHook("preHandler", requireAdmin);
  app.addHook("onSend", async (_request, reply, payload) => {
    reply.header("cache-control", "no-store");
    reply.header("x-robots-tag", "noindex");
    return payload;
  });

  app.get<RangeQuery>("/admin/report", { config: { rateLimit: { max: 30, timeWindow: "1 minute" } } }, async (request, reply) => {
    const report = await loadReport(request, reply);
    return report ? reply.send(report) : reply;
  });

  app.get<RangeQuery>("/admin/report.xlsx", { config: { rateLimit: { max: 10, timeWindow: "1 minute" } } }, async (request, reply) => {
    const report = await loadReport(request, reply);
    if (!report) return reply;
    request.log.info({ from: report.range.from, to: report.range.to }, "Admin Excel report");
    return reply
      .type("application/vnd.openxmlformats-officedocument.spreadsheetml.sheet")
      .header("content-disposition", `attachment; filename="${fileName(report, "xlsx")}"`)
      .send(await buildReportWorkbook(report));
  });

  app.get<RangeQuery>("/admin/report.pdf", { config: { rateLimit: { max: 10, timeWindow: "1 minute" } } }, async (request, reply) => {
    const report = await loadReport(request, reply);
    if (!report) return reply;
    request.log.info({ from: report.range.from, to: report.range.to }, "Admin PDF report");
    return reply
      .type("application/pdf")
      .header("content-disposition", `attachment; filename="${fileName(report, "pdf")}"`)
      .send(await buildReportPdf(report));
  });
}
