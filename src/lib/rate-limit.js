import { Redis } from "@upstash/redis";

const buckets = new Map();
const redis =
  process.env.UPSTASH_REDIS_REST_URL && process.env.UPSTASH_REDIS_REST_TOKEN
    ? new Redis({
        url: process.env.UPSTASH_REDIS_REST_URL,
        token: process.env.UPSTASH_REDIS_REST_TOKEN,
      })
    : null;

export function clientKey(request) {
  // Vercel supplies x-real-ip from the connecting client. Do not trust arbitrary
  // forwarded values when a trusted platform address is available.
  const realIp = request.headers.get("x-real-ip")?.trim();
  const forwarded = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim();
  const candidate = realIp || forwarded || "unknown";
  return candidate.slice(0, 128).replace(/[^a-zA-Z0-9:._-]/g, "_");
}

function localRateLimit(key, limit, windowMs, now) {
  if (buckets.size > 1000) {
    for (const [bucketKey, times] of buckets) {
      if (times.every((time) => now - time >= windowMs)) buckets.delete(bucketKey);
    }
  }

  // Bound memory even if a large number of distinct client keys arrive.
  if (!buckets.has(key) && buckets.size >= 5000) {
    const oldest = buckets.keys().next().value;
    if (oldest) buckets.delete(oldest);
  }

  const times = (buckets.get(key) || []).filter((time) => now - time < windowMs);
  if (times.length >= limit) {
    return { ok: false, retryAfter: Math.max(1, Math.ceil((times[0] + windowMs - now) / 1000)) };
  }

  times.push(now);
  buckets.set(key, times);
  return { ok: true };
}

export async function rateLimit(key, limit, windowMs) {
  const now = Date.now();

  if (!redis) {
    if (process.env.NODE_ENV === "production") {
      return { ok: false, unavailable: true, retryAfter: Math.ceil(windowMs / 1000) };
    }
    return localRateLimit(key, limit, windowMs, now);
  }

  try {
    const window = Math.floor(now / windowMs);
    const redisKey = `elviscode:rl:${key}:${window}`;
    const count = await redis.incr(redisKey);
    if (count === 1) await redis.expire(redisKey, Math.ceil(windowMs / 1000) + 5);
    if (count <= limit) return { ok: true };
    return {
      ok: false,
      retryAfter: Math.max(1, Math.ceil(((window + 1) * windowMs - now) / 1000)),
    };
  } catch (error) {
    console.error("Rate limiter unavailable:", error);
    // A production outage must not silently disable abuse protection.
    if (process.env.NODE_ENV === "production") {
      return { ok: false, unavailable: true, retryAfter: Math.ceil(windowMs / 1000) };
    }
    return localRateLimit(key, limit, windowMs, now);
  }
}
