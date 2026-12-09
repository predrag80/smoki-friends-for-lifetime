import cookie from "@fastify/cookie";
import cors from "@fastify/cors";
import multipart from "@fastify/multipart";
import rateLimit from "@fastify/rate-limit";
import Fastify, { type FastifyError, type FastifyRequest } from "fastify";

import { getEnv } from "./config/env.js";
import { isAllowedOrigin } from "./lib/origin.js";
import { prisma } from "./lib/prisma.js";
import { rateLimitKey } from "./lib/rate-limit-key.js";
import { limits, takeLimit } from "./lib/throttle.js";
import { closeRedisClient, getRedisClient } from "./lib/redis.js";
import { checkAlerts } from "./modules/admin/alerts.js";
import { adminRoutes } from "./modules/admin/routes.js";
import { authRoutes } from "./modules/auth/routes.js";
import { guardianRoutes } from "./modules/guardian/routes.js";
import { healthRoutes } from "./modules/health/routes.js";
import { meRoutes } from "./modules/me/routes.js";
import { sceneRoutes } from "./modules/scenes/routes.js";
import { sharedRoutes } from "./modules/shared/routes.js";
import { filmRoutes, publicShareRoutes } from "./modules/films/routes.js";
import { friendRoutes } from "./modules/friends/routes.js";
import { newsRoutes } from "./modules/news/routes.js";
import { reminderRoutes } from "./modules/reminders/routes.js";
import { storyRoutes } from "./modules/story/routes.js";

function parseCorsOrigins(value?: string): Set<string> {
  return new Set(
    (value ?? "")
      .split(",")
      .map((origin) => origin.trim())
      .filter(Boolean)
  );
}

export async function buildServer() {
  const env = getEnv();
  const app = Fastify({
    trustProxy: true,
    // A request (including a slow upload) that does not finish in 2 minutes is closed instead of hanging forever.
    requestTimeout: 120_000,
    logger: {
      serializers: {
        // Query strings can contain one-time tokens and /share/<token> is a public link; never write them to logs.
        req: (request) => ({
          method: request.method,
          url: request.url.split("?")[0].replace(/^\/share\/[^/]+/, "/share/:token"),
          host: request.host,
          remoteAddress: request.ip
        })
      }
    }
  });
  app.decorateRequest("userId", null);
  const allowedOrigins = parseCorsOrigins(env.CORS_ORIGINS);

  await app.register(cookie);
  await app.register(multipart, { limits: { fileSize: env.PHOTO_MAX_BYTES, files: 1, fields: 5 } });

  await app.register(cors, {
    credentials: true,
    methods: ["GET", "POST", "PUT", "DELETE", "OPTIONS"],
    origin: (origin, callback) => {
      // Same-origin and server-to-server requests have no Origin header.
      if (!origin || allowedOrigins.has(origin)) {
        callback(null, true);
        return;
      }
      callback(null, false);
    }
  });

  app.addHook("onRequest", async (request, reply) => {
    if (!isAllowedOrigin(request.method, request.headers.origin, allowedOrigins)) {
      return reply.code(403).send({ error: "FORBIDDEN_ORIGIN" });
    }
  });

  const limitKey = (request: FastifyRequest) =>
    rateLimitKey({ url: request.url, ip: request.ip, sessionToken: request.cookies[env.SESSION_COOKIE_NAME] });
  const redis = getRedisClient();
  await app.register(rateLimit, {
    global: true,
    max: 200,
    timeWindow: 60 * 1000,
    redis: redis ?? undefined,
    skipOnError: Boolean(redis),
    nameSpace: "sffl-rate-limit-",
    keyGenerator: limitKey,
    // Same error shape as the rest of the API so the app can show a clear message.
    errorResponseBuilder: (_request, context) => ({
      statusCode: context.statusCode,
      error: "RATE_LIMITED",
      message: `Too many requests, retry in ${context.after}`
    })
  });

  // Signed-in requests are limited per session (above); the IP address as a whole still has a ceiling.
  app.addHook("onRequest", async (request, reply) => {
    if (!limitKey(request).startsWith("s:") || (await takeLimit(limits.ipRequests(request.ip)))) return;
    const answer = { statusCode: 429, error: "RATE_LIMITED", message: "Too many requests from this address" };
    return reply.code(429).send(answer);
  });

  // Unexpected errors never send their message to the client (it can name tables, files or hosts): the app gets
  // the same shape as for every other error. Client errors (bad JSON, rate limit) keep Fastify's answer.
  app.setErrorHandler((error: FastifyError, request, reply) => {
    const status = error.statusCode && error.statusCode >= 400 && error.statusCode < 600 ? error.statusCode : 500;
    if (status < 500) return reply.code(status).send(error);
    request.log.error({ err: error }, "Request failed");
    return reply.code(status).send({ error: "INTERNAL_ERROR" });
  });
  app.setNotFoundHandler((_request, reply) => reply.code(404).send({ error: "NOT_FOUND" }));

  await app.register(healthRoutes);
  await app.register(sceneRoutes);
  await app.register(authRoutes);
  await app.register(guardianRoutes);
  await app.register(meRoutes);
  await app.register(storyRoutes);
  await app.register(sharedRoutes);
  await app.register(friendRoutes);
  await app.register(filmRoutes);
  await app.register(publicShareRoutes);
  await app.register(newsRoutes);
  await app.register(reminderRoutes);
  await app.register(adminRoutes);

  app.addHook("onClose", async () => {
    await prisma.$disconnect();
    await closeRedisClient();
  });

  return app;
}

export async function startServer() {
  const env = getEnv();
  const app = await buildServer();
  // Email alerts to ADMIN_EMAILS (queue, worker, failures) until real monitoring arrives.
  const alertTimer = setInterval(() => {
    checkAlerts(app.log).catch((error: unknown) => app.log.error({ err: error }, "Alert check failed"));
  }, 5 * 60 * 1000);

  const shutdown = async (signal: string) => {
    app.log.info({ signal }, "Shutting down API");
    clearInterval(alertTimer);
    await app.close();
    process.exit(0);
  };
  process.once("SIGINT", () => void shutdown("SIGINT"));
  process.once("SIGTERM", () => void shutdown("SIGTERM"));

  await app.listen({ host: env.HOST, port: env.PORT });
}
