import express from "express";
import cors from "cors";
import dotenv from "dotenv";
import { connectDB } from "./lib/db.js";
import { toNodeHandler } from "better-auth/node";
import { getAuth } from "./lib/auth.js";
import problems from "./routes/problems.js";
import solutions from "./routes/solutions.js";
import users from "./routes/users.js";
import comments from "./routes/comments.js";
import votes from "./routes/votes.js";
import saved from "./routes/saved.js";
import reports from "./routes/reports.js";
import notifications from "./routes/notifications.js";
import ai from "./routes/ai.js";
import admin from "./routes/admin.js";
dotenv.config();
const app=express();
const allowedOrigins = [...new Set([
  ...(process.env.CLIENT_URL || "").split(",").map((o) => o.trim()).filter(Boolean),
  "http://localhost:3000",
  "https://solveatlas-client.vercel.app",
])];
app.use(cors({
  origin: (origin, cb) => cb(null, !origin || allowedOrigins.includes(origin)),
  credentials: true,
}));
// Better Auth handler. It must come before express.json() because
// Better Auth reads the request body itself.
app.all("/api/auth/*", (req, res) => {
  const auth = getAuth();
  if (!auth) {
    return res.status(503).json({
      message: "Login is not set up yet. Set MONGO_URI and BETTER_AUTH_SECRET in the server .env.",
    });
  }
  return toNodeHandler(auth)(req, res);
});
app.use(express.json());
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
app.get("/",(req,res)=>res.json({message:"SolveAtlas API is running."}));
app.use("/api/problems",problems);
app.use("/api/solutions",solutions);
app.use("/api/users",users);
app.use("/api/comments",comments);
app.use("/api/votes",votes);
app.use("/api/saved-solutions",saved);
app.use("/api/reports",reports);
app.use("/api/notifications",notifications);
app.use("/api/ai",ai);
app.use("/api/admin",admin);
app.use((req,res)=>res.status(404).json({message:"Route not found."}));
const PORT=process.env.PORT||5000;
// Locally we listen on a port. On Vercel the exported app is the handler,
// so listening there would break the deployment.
if (!process.env.VERCEL) {
  connectDB().then(()=>app.listen(PORT,()=>console.log("SolveAtlas server on port",PORT)))
  .catch(e=>{console.error(e.message);app.listen(PORT,()=>console.log("Server started without DB. Set MONGO_URI."))});
}
export default app;
