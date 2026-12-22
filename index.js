import express from "express";
import cors from "cors";
import dotenv from "dotenv";
import { connectDB } from "./lib/db.js";
import { toNodeHandler } from "better-auth/node";
import { getAuth, trustedOriginList } from "./lib/auth.js";
import { createRateLimit, writeRateLimit } from "./lib/rate-limit.js";
import problems from "./routes/problems.js";
import solutions from "./routes/solutions.js";
import users from "./routes/users.js";
import comments from "./routes/comments.js";
import votes from "./routes/votes.js";
import saved from "./routes/saved.js";
import reports from "./routes/reports.js";
import notifications from "./routes/notifications.js";
import categories from "./routes/categories.js";
import contact from "./routes/contact.js";
import uploads from "./routes/uploads.js";
import ai from "./routes/ai.js";
import admin from "./routes/admin.js";

dotenv.config();
const app = express();
app.set("trust proxy", 1); // Vercel proxy: req.ip is the real client IP.
app.disable("x-powered-by");

// Security headers on every response (API only, no HTML pages here).
app.use((req, res, next) => {
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("X-Frame-Options", "DENY");
  res.setHeader("Referrer-Policy", "no-referrer");
  res.setHeader("Permissions-Policy", "camera=(), microphone=(), geolocation=()");
  res.setHeader("Content-Security-Policy", "default-src 'none'; frame-ancestors 'none'");
  res.setHeader("Cross-Origin-Resource-Policy", "cross-origin");
  if ((process.env.BETTER_AUTH_URL || "").startsWith("https://")) {
    res.setHeader("Strict-Transport-Security", "max-age=31536000; includeSubDomains");
  }
  next();
});

app.use(cors({
  origin: (origin, cb) => cb(null, !origin || trustedOriginList().includes(origin)),
  credentials: true,
}));

// Rate limits: auth attempts, AI chat (cost), and all other writes.
const authLimit = writeRateLimit({
  windowMs: 15 * 60 * 1000,
  max: 60,
  message: "Too many login attempts. Please wait a little and try again.",
});
const aiLimit = createRateLimit({
  windowMs: 10 * 60 * 1000,
  max: 30,
  message: "Too many AI messages. Please wait a little and try again.",
});
const writeLimit = writeRateLimit({ windowMs: 15 * 60 * 1000, max: 200 });

// Better Auth handler. It must come before express.json() because
// Better Auth reads the request body itself.
app.all("/api/auth/*", authLimit, (req, res) => {
  const auth = getAuth();
  if (!auth) {
    return res.status(503).json({
      message: "Login is not set up yet. Set MONGO_URI and BETTER_AUTH_SECRET in the server .env.",
    });
  }
  return toNodeHandler(auth)(req, res);
});

app.use(express.json({ limit: "100kb" }));

// On Vercel there is no long-running server, so make sure MongoDB is
// connected before any database route runs. Auth connects through its
// own adapter and the AI chatbot must work even without a database.
app.use("/api", async (req, res, next) => {
  if (req.path.startsWith("/auth") || req.path.startsWith("/ai")) return next();
  try {
    await connectDB();
    next();
  } catch {
    res.status(503).json({ message: "Database is not connected. Set MONGO_URI in Vercel / .env and allow network access in MongoDB Atlas." });
  }
});

app.use("/api/ai", aiLimit);
app.use("/api", writeLimit);

app.get("/", (req, res) => res.json({ message: "SolveAtlas API is running." }));
app.use("/api/problems", problems);
app.use("/api/solutions", solutions);
app.use("/api/users", users);
app.use("/api/comments", comments);
app.use("/api/votes", votes);
app.use("/api/saved-solutions", saved);
app.use("/api/reports", reports);
app.use("/api/notifications", notifications);
app.use("/api/categories", categories);
app.use("/api/contact", contact);
app.use("/api/uploads", uploads);
app.use("/api/ai", ai);
app.use("/api/admin", admin);
app.use((req, res) => res.status(404).json({ message: "Route not found." }));

// Central error handler: bad JSON / oversized body get clear messages,
// anything else is a plain 500 (no stack traces to clients).
// eslint-disable-next-line no-unused-vars
app.use((err, req, res, next) => {
  if (err?.type === "entity.too.large") {
    return res.status(413).json({ message: "Request is too large." });
  }
  if (err instanceof SyntaxError && "body" in err) {
    return res.status(400).json({ message: "Invalid JSON in request." });
  }
  return res.status(500).json({ message: "Something went wrong. Please try again." });
});

const PORT = process.env.PORT || 5000;
// Locally we listen on a port. On Vercel the exported app is the handler,
// so listening there would break the deployment.
if (!process.env.VERCEL) {
  connectDB().then(() => app.listen(PORT, () => console.log("SolveAtlas server on port", PORT)))
    .catch((e) => { console.error(e.message); app.listen(PORT, () => console.log("Server started without DB. Set MONGO_URI.")); });
}
export default app;
