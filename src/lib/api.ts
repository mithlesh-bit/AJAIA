import { NextResponse } from "next/server";
import { ZodError, type ZodType } from "zod";
import { HttpError } from "./errors";

/** Wraps a route handler so every failure becomes a consistent `{ error }` JSON response. */
export function handler<Args extends unknown[]>(fn: (...args: Args) => Promise<Response>) {
  return async (...args: Args): Promise<Response> => {
    try {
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

/** Parses a JSON body against a schema; malformed JSON is a 400, not a 500. */
export async function parseJson<T>(request: Request, schema: ZodType<T>): Promise<T> {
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
