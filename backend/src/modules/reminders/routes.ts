import { unsubscribeRequestSchema } from "@sffl/shared";
import type { FastifyInstance } from "fastify";

import { prisma } from "../../lib/prisma.js";
import { recordStat } from "../../lib/stats.js";
import { findAuthToken } from "../auth/accounts.js";

/**
 * Public one-click unsubscribe from reminder emails: from the app page (JSON body) or straight from the mail client
 * (List-Unsubscribe-Post: a form body, the token in the URL). It revokes the marketing consent; the link may be used
 * more than once.
 */
export async function reminderRoutes(app: FastifyInstance) {
  // Mail clients send "List-Unsubscribe=One-Click" as a form; the token comes from the URL.
  app.addContentTypeParser("application/x-www-form-urlencoded", { parseAs: "string" }, (_request, body, done) => done(null, body));

  app.post<{ Querystring: { token?: string } }>(
    "/reminders/unsubscribe",
    { config: { rateLimit: { max: 20, timeWindow: "1 minute" } } },
    async (request, reply) => {
      const parsed = unsubscribeRequestSchema.safeParse(
        typeof request.body === "object" && request.body !== null ? request.body : { token: request.query.token }
      );
      if (!parsed.success) return reply.code(400).send({ error: "INVALID_BODY" });

      const lookup = await findAuthToken("UNSUBSCRIBE", parsed.data.token);
      // A used token is fine too: unsubscribing twice changes nothing.
      if (lookup.status === "invalid" || lookup.status === "expired" || !lookup.token?.userId) {
        return reply.code(400).send({ error: "INVALID_TOKEN" });
      }
      const revoked = await prisma.consent.updateMany({
        where: { userId: lookup.token.userId, type: "MARKETING", revokedAt: null },
        data: { revokedAt: new Date() }
      });
      if (revoked.count > 0) void recordStat("reminder.unsubscribed");
      request.log.info("Unsubscribed from reminder emails");
      return reply.send({ unsubscribed: true });
    }
  );
}
