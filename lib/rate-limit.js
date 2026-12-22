// Simple in-memory rate limiter (per server instance). Enough to stop
// spam/AI-cost abuse on Vercel; limits reset on cold start, which is
// acceptable for this stage and needs no extra service.
export function createRateLimit({ windowMs = 15 * 60 * 1000, max = 120, message = "Too many requests. Please wait a little and try again." } = {}) {
  const hits = new Map(); // key -> { count, resetAt }

  function rateLimit(req, res, next) {
    const now = Date.now();
    const key = req.user?.id || req.ip || req.socket?.remoteAddress || "unknown";
    let entry = hits.get(key);
    if (!entry || entry.resetAt <= now) {
      entry = { count: 0, resetAt: now + windowMs };
      hits.set(key, entry);
    }
    entry.count += 1;
    // Opportunistic cleanup so the map cannot grow forever.
    if (hits.size > 5000) {
      for (const [k, v] of hits) if (v.resetAt <= now) hits.delete(k);
    }
    res.setHeader("X-RateLimit-Limit", String(max));
    res.setHeader("X-RateLimit-Remaining", String(Math.max(0, max - entry.count)));
    if (entry.count > max) {
      res.setHeader("Retry-After", String(Math.max(1, Math.ceil((entry.resetAt - now) / 1000))));
      return res.status(429).json({ message });
    }
    return next();
  }
  rateLimit.reset = () => hits.clear();
  return rateLimit;
}

// Only limit write methods (POST/PATCH/PUT/DELETE); reads stay free.
export function writeRateLimit(options) {
  const limiter = createRateLimit(options);
  return (req, res, next) => {
    if (["GET", "HEAD", "OPTIONS"].includes(req.method)) return next();
    return limiter(req, res, next);
  };
}
