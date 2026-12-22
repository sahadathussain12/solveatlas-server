// Placeholder auth check. Until Better Auth session wiring + env vars are
// set, private routes need a cookie/authorization header, and the user id
// comes from the x-user-id header. Replace req.user with the real
// Better Auth session user before public launch. Never trust the frontend.
export function requireAuth(req, res, next) {
  if (!req.headers.authorization && !req.headers.cookie) {
    return res.status(401).json({ message: "Please login first." });
  }
  req.user = { id: req.headers["x-user-id"] || "session-user", role: req.headers["x-user-role"] || "user" };
  next();
}
export function adminOnly(req, res, next) {
  if (req.user?.role !== "admin") return res.status(403).json({ message: "Admin only." });
  next();
}
