// Admin API. Every route needs a real Better Auth session AND the
// admin role, checked here on the server — the frontend is never trusted.
import express from "express";
import { ObjectId } from "mongodb";
import { getDB } from "../lib/db.js";
import { requireAuth, adminOnly } from "../middleware/auth.js";

const router = express.Router();
router.use(requireAuth, adminOnly);

const ROLES = ["user", "moderator", "expert", "admin"];
const safeUser = (u) => ({
  _id: u._id, name: u.name || "", email: u.email || "", image: u.image || "",
  role: u.role || "user", emailVerified: !!u.emailVerified, createdAt: u.createdAt || null,
});

// GET /api/admin/stats — real counts from the database
router.get("/stats", async (req, res) => {
  try {
    const db = getDB();
    const [users, problems, solutions, reports, pendingReports, recentUsers, recentProblems] =
      await Promise.all([
        db.collection("user").countDocuments(),
        db.collection("problems").countDocuments(),
        db.collection("solutions").countDocuments(),
        db.collection("reports").countDocuments(),
        db.collection("reports").countDocuments({ status: "pending" }),
        db.collection("user").find({}).sort({ createdAt: -1 }).limit(5).toArray(),
        db.collection("problems").find({}).sort({ createdAt: -1 }).limit(5).toArray(),
      ]);
    res.json({
      stats: { users, problems, solutions, reports, pendingReports },
      recentUsers: recentUsers.map(safeUser),
      recentProblems,
    });
  } catch {
    res.status(500).json({ message: "Could not load admin stats." });
  }
});

// GET /api/admin/users
router.get("/users", async (req, res) => {
  const users = await getDB().collection("user").find({}).sort({ createdAt: -1 }).limit(200).toArray();
  res.json({ users: users.map(safeUser) });
});

// PATCH /api/admin/users/:id/role  { role }
router.patch("/users/:id/role", async (req, res) => {
  if (!ObjectId.isValid(req.params.id)) return res.status(400).json({ message: "Invalid user id." });
  if (!ROLES.includes(req.body?.role)) return res.status(400).json({ message: "Invalid role." });
  if (String(req.user.id) === req.params.id && req.body.role !== "admin")
    return res.status(400).json({ message: "You cannot remove your own admin role." });
  const r = await getDB().collection("user").updateOne(
    { _id: new ObjectId(req.params.id) },
    { $set: { role: req.body.role, updatedAt: new Date() } }
  );
  if (!r.matchedCount) return res.status(404).json({ message: "User not found." });
  res.json({ message: "Role updated." });
});

// GET /api/admin/problems
router.get("/problems", async (req, res) => {
  const problems = await getDB().collection("problems").find({}).sort({ createdAt: -1 }).limit(200).toArray();
  res.json({ problems });
});

// DELETE /api/admin/problems/:id
router.delete("/problems/:id", async (req, res) => {
  if (!ObjectId.isValid(req.params.id)) return res.status(400).json({ message: "Invalid problem id." });
  const r = await getDB().collection("problems").deleteOne({ _id: new ObjectId(req.params.id) });
  if (!r.deletedCount) return res.status(404).json({ message: "Problem not found." });
  res.json({ message: "Problem deleted." });
});

// GET /api/admin/solutions
router.get("/solutions", async (req, res) => {
  const solutions = await getDB().collection("solutions").find({}).sort({ createdAt: -1 }).limit(200).toArray();
  res.json({ solutions });
});

// GET /api/admin/reports
router.get("/reports", async (req, res) => {
  const reports = await getDB().collection("reports").find({}).sort({ createdAt: -1 }).limit(200).toArray();
  res.json({ reports });
});

// PATCH /api/admin/reports/:id  { status: "resolved" | "rejected" }
router.patch("/reports/:id", async (req, res) => {
  if (!ObjectId.isValid(req.params.id)) return res.status(400).json({ message: "Invalid report id." });
  if (!["resolved", "rejected"].includes(req.body?.status))
    return res.status(400).json({ message: "Status must be resolved or rejected." });
  const r = await getDB().collection("reports").updateOne(
    { _id: new ObjectId(req.params.id) },
    { $set: { status: req.body.status, reviewedBy: req.user.id, reviewedAt: new Date() } }
  );
  if (!r.matchedCount) return res.status(404).json({ message: "Report not found." });
  res.json({ message: "Report updated." });
});

export default router;
