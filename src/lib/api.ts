import { NextResponse } from "next/server";
import { ZodError, type ZodType } from "zod";
import { HttpError } from "./errors";

const SAFE_METHODS = new Set(["GET", "HEAD", "OPTIONS"]);

/**
 * CSRF guard for state-changing requests. Browsers always send `Origin` on cross-site
 * POST/PATCH/PUT/DELETE, so a mismatch means another site is trying to act as the user.
 * Requests without `Origin` (curl, server-to-server) can't ride a victim's cookies, so they pass.
 */
export function isAllowedOrigin(request: Request): boolean {
  if (SAFE_METHODS.has(request.method)) return true;
  const origin = request.headers.get("origin");
  if (!origin) return true;
  try {
    return new URL(origin).host === new URL(request.url).host;
  } catch {
    return false;
  }
}

/** Wraps a route handler: CSRF check, then turns every failure into a consistent `{ error }` JSON response. */
export function handler<Args extends unknown[]>(fn: (...args: Args) => Promise<Response>) {
  return async (...args: Args): Promise<Response> => {
    try {
      const request = args[0];
      if (request instanceof Request && !isAllowedOrigin(request)) {
        throw new HttpError(403, "Cross-site request blocked");
      }
      return await fn(...args);
    } catch (err) {
      if (err instanceof HttpError) {
        const headers = err.retryAfter ? { "Retry-After": String(err.retryAfter) } : undefined;
        return NextResponse.json({ error: err.message }, { status: err.status, headers });
      }
      if (err instanceof ZodError) {
        return NextResponse.json({ error: err.issues[0]?.message ?? "Invalid request" }, { status: 400 });
      }
      console.error("[api] unexpected error", err);
      return NextResponse.json({ error: "Something went wrong. Please try again." }, { status: 500 });
    }
  };
}

/**
 * Parses a JSON body against a schema. Requires a JSON content type: HTML forms can't send
 * one cross-site, which closes form-based CSRF. Malformed JSON is a 400, not a 500.
 */
export async function parseJson<T>(request: Request, schema: ZodType<T>): Promise<T> {
  const type = request.headers.get("content-type") ?? "";
  if (!/^application\/json\b/i.test(type)) {
    throw new HttpError(415, "Content-Type must be application/json");
  }
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    throw new HttpError(400, "Request body must be valid JSON");
  }
  return schema.parse(body);
}

/** Absolute base URL for links in emails. APP_URL wins; otherwise the request's own origin. */
export function appUrl(request: Request): string {
  return (process.env.APP_URL || new URL(request.url).origin).replace(/\/+$/, "");
}
