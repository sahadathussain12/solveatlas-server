// Real Better Auth session check. The session cookie is verified on the
// server on every private route — the frontend is never trusted.
// Disabled accounts (admin sets disabled:true) are blocked with 403,
// and the role is read fresh from the DB so admin changes apply at once.
import { fromNodeHeaders } from "better-auth/node";
import { getAuth } from "../lib/auth.js";
import { tryGetDB } from "../lib/db.js";
import { findUserById } from "../lib/data.js";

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
    if (req.user.disabled) {
      return res.status(403).json({ message: "Your account is disabled. Contact the SolveAtlas admin." });
    }
    const db = tryGetDB();
    if (db) {
      const fresh = await findUserById(db, req.user.id).catch(() => null);
      if (fresh) {
        if (fresh.disabled) {
          return res.status(403).json({ message: "Your account is disabled. Contact the SolveAtlas admin." });
        }
        req.user = {
          ...req.user,
          role: fresh.role || req.user.role,
          name: fresh.name || req.user.name,
          image: fresh.image ?? req.user.image,
          bio: fresh.bio || "",
          country: fresh.country || "",
          username: fresh.username || "",
          website: fresh.website || "",
          isExpert: !!fresh.isExpert,
        };
      }
    }
    next();
  } catch {
    return res.status(401).json({ message: "Please login first." });
  }
}

export function adminOnly(req, res, next) {
  if (req.user?.role !== "admin") return res.status(403).json({ message: "Admin only." });
  next();
}
