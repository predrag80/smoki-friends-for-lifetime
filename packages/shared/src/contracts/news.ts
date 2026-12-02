import { z } from "zod";

import { newsKinds } from "../domain/news.js";

export const newsItemSchema = z.object({
  id: z.string(),
  kind: z.enum(newsKinds),
  /** When it happened (ISO); newer than the last visit means unread. */
  at: z.string(),
  unread: z.boolean(),
  /** Values for the text: names, scene, moment, date, inspiration id. */
  values: z.record(z.string(), z.string()),
  href: z.string()
});
export type NewsItem = z.infer<typeof newsItemSchema>;

export const newsResponseSchema = z.object({ items: z.array(newsItemSchema), unread: z.number() });
export type NewsResponse = z.infer<typeof newsResponseSchema>;

export const unsubscribeRequestSchema = z.object({ token: z.string().min(20).max(200) });
