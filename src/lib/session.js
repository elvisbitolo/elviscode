import { createHash, createHmac, timingSafeEqual } from "node:crypto";

const COOKIE_NAME = "elviscode_session";
const SESSION_MAX_AGE = 60 * 60 * 24;
const SESSION_SECRET_LABEL = "elviscode-session-v1";

export function isPasswordProtected() {
  return Boolean(process.env.APP_PASSWORD);
}

function sessionSignature(expiresAt) {
  return createHmac("sha256", process.env.APP_PASSWORD || "")
    .update(`${SESSION_SECRET_LABEL}:${expiresAt}`)
    .digest("hex");
}

function safeEqualText(a, b) {
  const left = createHash("sha256").update(String(a)).digest();
  const right = createHash("sha256").update(String(b)).digest();
  return timingSafeEqual(left, right);
}

function createSessionToken() {
  const expiresAt = Math.floor(Date.now() / 1000) + SESSION_MAX_AGE;
  return `${expiresAt}.${sessionSignature(expiresAt)}`;
}

function isValidSessionToken(token) {
  if (typeof token !== "string" || token.length > 160) return false;
  const separator = token.indexOf(".");
  if (separator < 1) return false;

  const expiresAt = Number(token.slice(0, separator));
  const signature = token.slice(separator + 1);
  const now = Math.floor(Date.now() / 1000);

  if (!Number.isSafeInteger(expiresAt) || expiresAt <= now || expiresAt > now + SESSION_MAX_AGE + 60) {
    return false;
  }

  return safeEqualText(signature, sessionSignature(expiresAt));
}

export function isUnlocked(request) {
  if (!isPasswordProtected()) return true;
  const value = request.cookies.get(COOKIE_NAME)?.value;
  return isValidSessionToken(value);
}

export function passwordMatches(password) {
  if (typeof password !== "string" || !process.env.APP_PASSWORD) return false;
  return safeEqualText(password, process.env.APP_PASSWORD);
}

export function setSessionCookie(response, unlocked) {
  if (unlocked) {
    response.cookies.set(COOKIE_NAME, createSessionToken(), {
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      path: "/",
      maxAge: SESSION_MAX_AGE,
    });
  } else {
    response.cookies.delete(COOKIE_NAME);
  }
  return response;
}
