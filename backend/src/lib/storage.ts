import type { Readable } from "node:stream";

import {
  DeleteObjectsCommand,
  GetObjectCommand,
  HeadObjectCommand,
  ListObjectsV2Command,
  PutObjectCommand,
  S3Client
} from "@aws-sdk/client-s3";

import { getEnv } from "../config/env.js";

let client: S3Client | null = null;

function getConfig() {
  const env = getEnv();
  if (!env.STORAGE_ENDPOINT || !env.STORAGE_BUCKET || !env.STORAGE_ACCESS_KEY_ID || !env.STORAGE_SECRET_ACCESS_KEY) {
    throw new Error("Object storage is not configured (STORAGE_* variables).");
  }
  return {
    bucket: env.STORAGE_BUCKET,
    client: (client ??= new S3Client({
      endpoint: env.STORAGE_ENDPOINT,
      region: env.STORAGE_REGION,
      forcePathStyle: env.STORAGE_FORCE_PATH_STYLE,
      // A storage that stops answering must not hold a request or a job forever (requestTimeout: no data for 60 s).
      requestHandler: { connectionTimeout: 5_000, requestTimeout: 60_000 },
      credentials: { accessKeyId: env.STORAGE_ACCESS_KEY_ID, secretAccessKey: env.STORAGE_SECRET_ACCESS_KEY }
    }))
  };
}

/** Private bucket only; files are served to their owner through GET /media/:id. */
export async function putObject(key: string, body: Buffer, contentType: string): Promise<void> {
  const { client, bucket } = getConfig();
  await client.send(new PutObjectCommand({ Bucket: bucket, Key: key, Body: body, ContentType: contentType }));
}

export async function getObject(key: string): Promise<Buffer> {
  const { client, bucket } = getConfig();
  const response = await client.send(new GetObjectCommand({ Bucket: bucket, Key: key }));
  if (!response.Body) throw new Error(`Empty object body for ${key}`);
  return Buffer.from(await response.Body.transformToByteArray());
}

/** Size of a stored file in bytes (for files saved before their size was recorded). */
export async function objectSize(key: string): Promise<number> {
  const { client, bucket } = getConfig();
  const response = await client.send(new HeadObjectCommand({ Bucket: bucket, Key: key }));
  return response.ContentLength ?? 0;
}

/**
 * A stored file, or one byte range of it, as a stream: videos are sent to the browser without loading them into the
 * API's memory.
 */
export async function getObjectStream(key: string, range?: { start: number; end: number }): Promise<Readable> {
  const { client, bucket } = getConfig();
  const response = await client.send(
    new GetObjectCommand({ Bucket: bucket, Key: key, ...(range ? { Range: `bytes=${range.start}-${range.end}` } : {}) })
  );
  if (!response.Body) throw new Error(`Empty object body for ${key}`);
  return response.Body as Readable;
}

export async function deleteObjects(keys: string[]): Promise<void> {
  if (keys.length === 0) return;
  const { client, bucket } = getConfig();
  for (let index = 0; index < keys.length; index += 1000) {
    const batch = keys.slice(index, index + 1000);
    await client.send(
      new DeleteObjectsCommand({ Bucket: bucket, Delete: { Objects: batch.map((Key) => ({ Key })), Quiet: true } })
    );
  }
}

/** Every key under a prefix (all pages). */
export async function listObjectKeys(prefix: string): Promise<string[]> {
  const { client, bucket } = getConfig();
  const keys: string[] = [];
  let token: string | undefined;
  do {
    const page = await client.send(
      new ListObjectsV2Command({ Bucket: bucket, Prefix: prefix, ContinuationToken: token })
    );
    keys.push(...(page.Contents ?? []).flatMap((item) => (item.Key ? [item.Key] : [])));
    token = page.IsTruncated ? page.NextContinuationToken : undefined;
  } while (token);
  return keys;
}

export function mediaKey(userId: string, kind: "source" | "photo" | "video" | "film", id: string, extension: string) {
  return `users/${userId}/${kind}/${id}.${extension}`;
}
