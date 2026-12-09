import { Readable } from "node:stream";

import type { FastifyReply, FastifyRequest } from "fastify";

import { parseRange } from "../modules/story/service.js";
import { getObjectStream, objectSize } from "./storage.js";

/**
 * Sends a stored file with Range support (206 for one byte range, 416 for a range past the end), which browsers need
 * to play and seek in videos (Safari plays MP4 only that way). The file is streamed from storage, only the requested
 * bytes, so many viewers of a film do not fill the API's memory. `cache` is a Cache-Control value.
 * `countsAsView` is false for HEAD and for Safari's two-byte probe (`bytes=0-1`) before it plays a video.
 */
export async function sendStoredFile(
  request: FastifyRequest,
  reply: FastifyReply,
  file: { storageKey: string; contentType: string; byteSize: number | null },
  cache: string
): Promise<{ countsAsView: boolean }> {
  const size = file.byteSize ?? (await objectSize(file.storageKey));
  reply
    .header("cache-control", cache)
    .header("x-content-type-options", "nosniff")
    .header("accept-ranges", "bytes")
    .type(file.contentType);

  const range = parseRange(request.headers.range, size);
  if (range === "invalid") {
    await reply.code(416).header("content-range", `bytes */${size}`).send();
    return { countsAsView: false };
  }
  const head = request.method === "HEAD";
  if (range) {
    reply
      .code(206)
      .header("content-range", `bytes ${range.start}-${range.end}/${size}`)
      .header("content-length", range.end - range.start + 1);
    await reply.send(head ? noBody() : await getObjectStream(file.storageKey, range));
    return { countsAsView: !head && range.start === 0 && range.end > 1 };
  }
  reply.header("content-length", size);
  await reply.send(head ? noBody() : await getObjectStream(file.storageKey));
  return { countsAsView: !head };
}

/** HEAD reads nothing from storage; an empty stream keeps the Content-Length set above (Fastify sets 0 otherwise). */
function noBody(): Readable {
  return Readable.from([]);
}
