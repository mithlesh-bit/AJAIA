/** An error that maps directly to an HTTP response. Thrown by services, caught by route handlers. */
export class HttpError extends Error {
  constructor(
    public readonly status: number,
    message: string,
    /** Seconds until the client may retry (sent as the Retry-After header on 429s). */
    public readonly retryAfter?: number,
  ) {
    super(message);
    this.name = "HttpError";
  }
}

export const notFound = (what = "Document") => new HttpError(404, `${what} not found`);
export const forbidden = (message = "You don't have permission to do that") =>
  new HttpError(403, message);
export const badRequest = (message: string) => new HttpError(400, message);
export const tooManyRequests = (message: string, retryAfter: number) =>
  new HttpError(429, message, Math.max(1, Math.ceil(retryAfter)));
