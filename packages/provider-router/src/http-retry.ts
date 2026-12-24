export class HttpTransportError extends Error {
  constructor(
    message: string,
    public readonly status: number,
    public readonly retryable: boolean,
  ) {
    super(message);
    this.name = "HttpTransportError";
  }
}

export type FetchLike = (input: string, init?: RequestInit) => Promise<Response>;

export function isRetryableHttpStatus(status: number): boolean {
  return status === 429 || status === 502 || status === 503 || status === 504;
}

export async function fetchWithBoundedRetry(
  url: string,
  init: RequestInit,
  options: {
    maxAttempts?: number;
    backoffMs?: number;
    timeoutMs?: number;
    fetchFn?: FetchLike;
  } = {},
): Promise<Response> {
  const maxAttempts = Math.min(options.maxAttempts ?? 3, 3);
  const backoffMs = options.backoffMs ?? 0;
  const timeoutMs = options.timeoutMs ?? 30_000;
  const fetchFn = options.fetchFn ?? fetch;

  let lastError: unknown;
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      const res = await fetchFn(url, {
        ...init,
        signal: init.signal ?? AbortSignal.timeout(timeoutMs),
      });

      if (res.ok) return res;

      const retryable = isRetryableHttpStatus(res.status);
      const err = new HttpTransportError(
        `HTTP ${res.status} from ${url}`,
        res.status,
        retryable,
      );
      if (!retryable || attempt >= maxAttempts) {
        throw err;
      }
      lastError = err;
    } catch (err) {
      lastError = err;
      if (err instanceof HttpTransportError && !err.retryable) {
        throw err;
      }
      if (attempt >= maxAttempts) {
        throw err;
      }
    }

    if (backoffMs > 0) {
      await new Promise((r) => setTimeout(r, backoffMs * attempt));
    }
  }

  throw lastError;
}
