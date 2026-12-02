import type { FastifyReply, FastifyRequest } from "fastify";

import { adminEmails, getEnv } from "../../config/env.js";
import { prisma } from "../../lib/prisma.js";
import { getSessionUserId, readSessionToken } from "../auth/session.js";

type AdminCandidate = { email: string; emailVerifiedAt: Date | null; deletedAt: Date | null };

/**
 * Only our team opens the admin pages (ADMIN_EMAILS). The address must be verified: otherwise anyone could register
 * an admin address that has no account yet and sign in without access to its mailbox.
 */
export function isAdmin(user: AdminCandidate | null, admins: Set<string>): boolean {
  return Boolean(user && !user.deletedAt && user.emailVerifiedAt && admins.has(user.email.toLowerCase()));
}

/** preHandler for /admin routes; everyone else gets 404, so the pages do not reveal that they exist. */
export async function requireAdmin(request: FastifyRequest, reply: FastifyReply) {
  const admins = adminEmails(getEnv());
  const token = readSessionToken(request);
  const userId = admins.size > 0 && token ? await getSessionUserId(token) : null;
  const user = userId
    ? await prisma.user.findUnique({ where: { id: userId }, select: { email: true, emailVerifiedAt: true, deletedAt: true } })
    : null;
  if (!isAdmin(user, admins)) return reply.code(404).send({ error: "NOT_FOUND" });
  request.userId = userId;
}
