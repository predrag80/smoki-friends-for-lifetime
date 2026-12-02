import type { FastifyReply, FastifyRequest } from "fastify";

import { parseRange } from "../modules/story/service.js";
import { getObject } from "./storage.js";

/**
 * Sends a stored file with Range support (206 for one byte range, 416 for a range past the end), which browsers need
 * to play and seek in videos (Safari plays MP4 only that way). `cache` is a Cache-Control value.
 */
export async function sendStoredFile(
  request: FastifyRequest,
  reply: FastifyReply,
  file: { storageKey: string; contentType: string },
  cache: string
): Promise<{ firstBytes: boolean }> {
  const body = await getObject(file.storageKey);
  reply
    .header("cache-control", cache)
    .header("x-content-type-options", "nosniff")
    .header("accept-ranges", "bytes")
    .type(file.contentType);

  const range = parseRange(request.headers.range, body.length);
  if (range === "invalid") {
    await reply.code(416).header("content-range", `bytes */${body.length}`).send();
    return { firstBytes: false };
  }
  if (range) {
    await reply
      .code(206)
      .header("content-range", `bytes ${range.start}-${range.end}/${body.length}`)
      .send(body.subarray(range.start, range.end + 1));
    return { firstBytes: range.start === 0 };
  }
  await reply.send(body);
  return { firstBytes: true };
}
