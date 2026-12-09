import { getApiBaseUrl } from "./api-base-url";

export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string
  ) {
    super(code);
  }
}

type ApiOptions = {
  method?: "GET" | "POST" | "PUT" | "DELETE";
  body?: unknown;
  form?: FormData;
  /** Abort after this many milliseconds and fail with code TIMEOUT (used for uploads on slow networks). */
  timeoutMs?: number;
};

/** Browser calls to the API. The session cookie is sent with every request. */
export async function apiFetch<T>(path: string, options: ApiOptions = {}): Promise<T> {
  let response: Response;
  const controller = options.timeoutMs ? new AbortController() : null;
  const timer = controller ? setTimeout(() => controller.abort(), options.timeoutMs) : null;
  try {
    response = await fetch(`${getApiBaseUrl()}${path}`, {
      method: options.method ?? "GET",
      credentials: "include",
      headers: options.body === undefined ? undefined : { "content-type": "application/json" },
      body: options.form ?? (options.body === undefined ? undefined : JSON.stringify(options.body)),
      signal: controller?.signal
    });
  } catch {
    throw new ApiError(0, controller?.signal.aborted ? "TIMEOUT" : "NETWORK");
  } finally {
    if (timer) clearTimeout(timer);
  }

  if (response.status === 204) {
    return undefined as T;
  }

  const data: unknown = await response.json().catch(() => null);

  if (!response.ok) {
    // The API's own code wins (e.g. STORY_LIMIT_REACHED is also a 429); a bare 429 is a rate limit.
    const code =
      typeof data === "object" && data !== null && "error" in data && typeof data.error === "string"
        ? data.error
        : response.status === 429
          ? "RATE_LIMITED"
          : "UNKNOWN";
    throw new ApiError(response.status, code);
  }

  return data as T;
}

/**
 * Queries are tried again only when trying again can help (no connection, a timeout, a server error), at most twice;
 * an answer like 401 or 404 stays the same and is shown at once.
 */
export function shouldRetry(failures: number, error: unknown): boolean {
  if (failures >= 2) return false;
  return !(error instanceof ApiError) || error.status === 0 || error.status >= 500;
}

export function errorCode(error: unknown): string {
  return error instanceof ApiError ? error.code : "UNKNOWN";
}
