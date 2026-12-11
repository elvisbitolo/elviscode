import { NextResponse } from "next/server";
import { isPasswordProtected, passwordMatches, setSessionCookie } from "../../../lib/session";
import { clientKey, rateLimit } from "../../../lib/rate-limit";
import { readJsonBody } from "../../../lib/request-body";

const MAX_AUTH_BODY_BYTES = 4_096;

export async function POST(request) {
  if (!(request.headers.get("content-type") || "").toLowerCase().includes("application/json")) {
    return NextResponse.json({ error: "Content-Type must be application/json." }, { status: 415 });
  }

  const limit = await rateLimit(`auth:${clientKey(request)}`, 8, 60_000);
  if (!limit.ok) {
    return NextResponse.json(
      { error: limit.unavailable ? "Authentication is temporarily unavailable." : "Too many attempts. Try again shortly." },
      {
        status: limit.unavailable ? 503 : 429,
        headers: { "Retry-After": String(limit.retryAfter) },
      }
    );
  }

  const parsed = await readJsonBody(request, MAX_AUTH_BODY_BYTES);
  if (!parsed.ok) {
    return NextResponse.json({ error: parsed.error }, { status: parsed.status });
  }

  if (!isPasswordProtected()) return NextResponse.json({ ok: true });

  if (!passwordMatches(parsed.value?.password ?? "")) {
    return NextResponse.json({ error: "Incorrect password." }, { status: 401 });
  }

  return setSessionCookie(NextResponse.json({ ok: true }), true);
}
