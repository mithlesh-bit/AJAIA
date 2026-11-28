import { SignJWT, jwtVerify } from "jose";

export const SESSION_COOKIE = "ajaia_session";
export const SESSION_MAX_AGE = 60 * 60 * 24 * 7; // 7 days

/** Shared server secret: signs session JWTs and keys the OTP HMAC. */
export function sessionSecret(): string {
  const secret = process.env.SESSION_SECRET;
  if (!secret || secret.length < 32) {
    if (process.env.NODE_ENV === "production") {
      throw new Error("SESSION_SECRET must be set to a string of at least 32 characters");
    }
    return "dev-only-insecure-session-secret-change-me";
  }
  return secret;
}

const key = () => new TextEncoder().encode(sessionSecret());

export async function signSession(userId: string): Promise<string> {
  return new SignJWT({})
    .setProtectedHeader({ alg: "HS256" })
    .setSubject(userId)
    .setIssuedAt()
    .setExpirationTime(`${SESSION_MAX_AGE}s`)
    .sign(key());
}

/** Returns the user id from a valid token, or null for missing/expired/tampered tokens. */
export async function verifySession(token: string | undefined): Promise<string | null> {
  if (!token) return null;
  try {
    const { payload } = await jwtVerify(token, key(), { algorithms: ["HS256"] });
    return payload.sub ?? null;
  } catch {
    return null;
  }
}

export const sessionCookieOptions = {
  httpOnly: true,
  sameSite: "lax" as const,
  secure: process.env.NODE_ENV === "production",
  path: "/",
  maxAge: SESSION_MAX_AGE,
};
