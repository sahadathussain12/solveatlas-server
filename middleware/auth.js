// Real Better Auth session check. The session cookie is verified on the
// server on every private route — the frontend is never trusted.
import { fromNodeHeaders } from "better-auth/node";
import { getAuth } from "../lib/auth.js";

export async function requireAuth(req, res, next) {
  const auth = getAuth();
  if (!auth) {
    return res.status(503).json({
      message: "Login is not set up yet. Set MONGO_URI and BETTER_AUTH_SECRET in the server .env.",
    });
  }
  try {
    const session = await auth.api.getSession({ headers: fromNodeHeaders(req.headers) });
    if (!session) return res.status(401).json({ message: "Please login first." });
    req.user = { ...session.user, role: session.user.role || "user" };
    req.session = session.session;
    next();
  } catch {
    return res.status(401).json({ message: "Please login first." });
  }
}

export function adminOnly(req, res, next) {
  if (req.user?.role !== "admin") return res.status(403).json({ message: "Admin only." });
  next();
}
