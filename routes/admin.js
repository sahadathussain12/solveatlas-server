// Admin API. Every route needs a real Better Auth session AND the
// admin role, checked here on the server — the frontend is never trusted.
import express from "express";
import { getDB } from "../lib/db.js";
import { requireAuth, adminOnly } from "../middleware/auth.js";
import { cleanStr, escapeRegex } from "../lib/validate.js";
import {
  oid, userIdQuery, deleteProblemCascade, deleteSolutionCascade, listProblems, listSolutions,
} from "../lib/data.js";

const router = express.Router();
router.use(requireAuth, adminOnly);

const ROLES = ["user", "moderator", "expert", "admin"];
const safeUser = (u) => ({
  _id: u._id,
  id: String(u._id),
  name: u.name || "",
  email: u.email || "",
  image: u.image || "",
  role: u.role || "user",
  username: u.username || "",
  country: u.country || "",
  isExpert: !!u.isExpert,
  disabled: !!u.disabled,
  emailVerified: !!u.emailVerified,
  createdAt: u.createdAt || null,
});

// GET /api/admin/stats — real counts + last 7 days activity.
router.get("/stats", async (req, res) => {
  try {
    const db = getDB();
    const since = new Date();
    since.setUTCHours(0, 0, 0, 0);
    since.setUTCDate(since.getUTCDate() - 6);
    const dayCounts = (collection) =>
      db.collection(collection).aggregate([
        { $match: { createdAt: { $gte: since } } },
        { $group: { _id: { $dateToString: { format: "%Y-%m-%d", date: "$createdAt" } }, n: { $sum: 1 } } },
      ]).toArray();
    const [
      users, problems, solutions, comments, reports, pendingReports, votes,
      recentUsers, recentProblems, byCategory, problemDays, solutionDays,
    ] = await Promise.all([
      db.collection("user").countDocuments(),
      db.collection("problems").countDocuments(),
      db.collection("solutions").countDocuments(),
      db.collection("comments").countDocuments(),
      db.collection("reports").countDocuments(),
      db.collection("reports").countDocuments({ status: "pending" }),
      db.collection("votes").countDocuments(),
      db.collection("user").find({}).sort({ createdAt: -1 }).limit(5).toArray(),
      db.collection("problems").find({}).sort({ createdAt: -1 }).limit(5).toArray(),
      db.collection("problems").aggregate([
        { $group: { _id: "$category", count: { $sum: 1 } } },
        { $sort: { count: -1 } },
      ]).toArray(),
      dayCounts("problems"),
      dayCounts("solutions"),
    ]);
    const pByDay = new Map(problemDays.map((d) => [d._id, d.n]));
    const sByDay = new Map(solutionDays.map((d) => [d._id, d.n]));
    const last7Days = [];
    for (let i = 0; i < 7; i++) {
      const d = new Date(since);
      d.setUTCDate(since.getUTCDate() + i);
      const date = d.toISOString().slice(0, 10);
      last7Days.push({ date, problems: pByDay.get(date) || 0, solutions: sByDay.get(date) || 0 });
    }
    res.json({
      stats: { users, problems, solutions, comments, reports, pendingReports, votes },
      recentUsers: recentUsers.map(safeUser),
      recentProblems: recentProblems.map((p) => ({ ...p, status: String(p.status || "open").toLowerCase() })),
      byCategory: byCategory.map((c) => ({ category: c._id || "Unknown", count: c.count })),
      last7Days,
    });
  } catch {
    res.status(500).json({ message: "Could not load admin stats." });
  }
});

// GET /api/admin/users?search=
router.get("/users", async (req, res) => {
  try {
    const q = {};
    if (typeof req.query.search === "string" && req.query.search.trim()) {
      const rx = new RegExp(escapeRegex(req.query.search.trim().slice(0, 100)), "i");
      q.$or = [{ name: rx }, { email: rx }, { username: rx }];
    }
    const users = await getDB().collection("user").find(q).sort({ createdAt: -1 }).limit(200).toArray();
    res.json({ users: users.map(safeUser) });
  } catch {
    res.status(500).json({ message: "Could not load users." });
  }
});

// PATCH /api/admin/users/:id { role?, isExpert?, disabled? }
router.patch("/users/:id", async (req, res) => {
  try {
    const db = getDB();
    const body = req.body || {};
    const update = {};
    const isSelf = String(req.user.id) === req.params.id;
    if (body.role !== undefined) {
      if (!ROLES.includes(body.role)) return res.status(400).json({ message: "Invalid role." });
      if (isSelf && body.role !== "admin") {
        return res.status(400).json({ message: "You cannot remove your own admin role." });
      }
      update.role = body.role;
    }
    if (body.isExpert !== undefined) {
      if (typeof body.isExpert !== "boolean") return res.status(400).json({ message: "isExpert must be true or false." });
      update.isExpert = body.isExpert;
    }
    if (body.disabled !== undefined) {
      if (typeof body.disabled !== "boolean") return res.status(400).json({ message: "disabled must be true or false." });
      if (isSelf && body.disabled) return res.status(400).json({ message: "You cannot disable your own account." });
      update.disabled = body.disabled;
    }
    if (!Object.keys(update).length) return res.status(400).json({ message: "Nothing to update." });
    update.updatedAt = new Date();
    const r = await db.collection("user").updateOne(userIdQuery(req.params.id), { $set: update });
    if (!r.matchedCount) return res.status(404).json({ message: "User not found." });
    const user = await db.collection("user").findOne(userIdQuery(req.params.id));
    res.json({ message: "User updated.", user: safeUser(user) });
  } catch {
    res.status(500).json({ message: "Could not update user." });
  }
});

// PATCH /api/admin/users/:id/role { role } (kept for older client)
router.patch("/users/:id/role", async (req, res) => {
  if (!ROLES.includes(req.body?.role)) return res.status(400).json({ message: "Invalid role." });
  if (String(req.user.id) === req.params.id && req.body.role !== "admin") {
    return res.status(400).json({ message: "You cannot remove your own admin role." });
  }
  try {
    const r = await getDB().collection("user").updateOne(
      userIdQuery(req.params.id),
      { $set: { role: req.body.role, updatedAt: new Date() } }
    );
    if (!r.matchedCount) return res.status(404).json({ message: "User not found." });
    res.json({ message: "Role updated." });
  } catch {
    res.status(500).json({ message: "Could not update role." });
  }
});

// GET /api/admin/problems
router.get("/problems", async (req, res) => {
  try {
    const result = await listProblems(getDB(), {}, { sort: "latest", page: 1, limit: 50 });
    res.json({ problems: result.problems, total: result.total });
  } catch {
    res.status(500).json({ message: "Could not load problems." });
  }
});

// DELETE /api/admin/problems/:id (cascades)
router.delete("/problems/:id", async (req, res) => {
  if (!oid(req.params.id)) return res.status(400).json({ message: "Invalid problem id." });
  try {
    const deleted = await deleteProblemCascade(getDB(), req.params.id);
    if (!deleted) return res.status(404).json({ message: "Problem not found." });
    res.json({ message: "Problem deleted." });
  } catch {
    res.status(500).json({ message: "Could not delete problem." });
  }
});

// GET /api/admin/solutions
router.get("/solutions", async (req, res) => {
  try {
    const result = await listSolutions(getDB(), {}, { sort: "latest", page: 1, limit: 50 });
    res.json({ solutions: result.solutions, total: result.total });
  } catch {
    res.status(500).json({ message: "Could not load solutions." });
  }
});

// DELETE /api/admin/solutions/:id (cascades)
router.delete("/solutions/:id", async (req, res) => {
  if (!oid(req.params.id)) return res.status(400).json({ message: "Invalid solution id." });
  try {
    const deleted = await deleteSolutionCascade(getDB(), req.params.id);
    if (!deleted) return res.status(404).json({ message: "Solution not found." });
    res.json({ message: "Solution deleted." });
  } catch {
    res.status(500).json({ message: "Could not delete solution." });
  }
});

// GET /api/admin/reports
router.get("/reports", async (req, res) => {
  try {
    const reports = await getDB().collection("reports").find({}).sort({ createdAt: -1 }).limit(200).toArray();
    res.json({ reports });
  } catch {
    res.status(500).json({ message: "Could not load reports." });
  }
});

// PATCH /api/admin/reports/:id { status: "resolved" | "rejected" }
router.patch("/reports/:id", async (req, res) => {
  const rid = oid(req.params.id);
  if (!rid) return res.status(400).json({ message: "Invalid report id." });
  if (!["resolved", "rejected"].includes(req.body?.status)) {
    return res.status(400).json({ message: "Status must be resolved or rejected." });
  }
  try {
    const r = await getDB().collection("reports").updateOne(
      { _id: rid },
      { $set: { status: req.body.status, reviewedBy: String(req.user.id), reviewedAt: new Date() } }
    );
    if (!r.matchedCount) return res.status(404).json({ message: "Report not found." });
    res.json({ message: "Report updated." });
  } catch {
    res.status(500).json({ message: "Could not update report." });
  }
});

// ---- Categories (admin CRUD; name unique) ----
function validateCategoryBody(body, { partial = false } = {}) {
  const out = {};
  if (!partial || body.name !== undefined) {
    const r = cleanStr(body.name, { field: "Category name", min: 2, max: 50, required: true });
    if (r.error) return r;
    out.name = r.value;
  }
  if (body.icon !== undefined) {
    const r = cleanStr(body.icon, { field: "Icon", max: 10 });
    if (r.error) return r;
    out.icon = r.value || "📌";
  }
  if (body.desc !== undefined || body.description !== undefined) {
    const r = cleanStr(body.desc ?? body.description, { field: "Description", max: 200 });
    if (r.error) return r;
    out.desc = r.value;
  }
  return { value: out };
}

router.get("/categories", async (req, res) => {
  try {
    const db = getDB();
    const [stored, counts] = await Promise.all([
      db.collection("categories").find({}).sort({ createdAt: 1 }).toArray(),
      db.collection("problems").aggregate([{ $group: { _id: "$category", n: { $sum: 1 } } }]).toArray(),
    ]);
    const countByName = new Map(counts.map((c) => [c._id, c.n]));
    res.json({
      categories: stored.map((c) => ({ ...c, desc: c.desc || c.description || "", problemCount: countByName.get(c.name) || 0 })),
    });
  } catch {
    res.status(500).json({ message: "Could not load categories." });
  }
});

router.post("/categories", async (req, res) => {
  try {
    const db = getDB();
    const v = validateCategoryBody(req.body || {});
    if (v.error) return res.status(400).json({ message: v.error });
    const exists = await db.collection("categories").findOne({ name: v.value.name });
    if (exists) return res.status(409).json({ message: "That category already exists." });
    const doc = { icon: "📌", desc: "", ...v.value, createdAt: new Date(), updatedAt: new Date() };
    try {
      const r = await db.collection("categories").insertOne(doc);
      res.status(201).json({ message: "Category created.", category: { ...doc, _id: r.insertedId, problemCount: 0 } });
    } catch (e) {
      if (e.code === 11000) return res.status(409).json({ message: "That category already exists." });
      throw e;
    }
  } catch {
    res.status(500).json({ message: "Could not create category." });
  }
});

router.patch("/categories/:id", async (req, res) => {
  const cid = oid(req.params.id);
  if (!cid) return res.status(400).json({ message: "Invalid category id." });
  try {
    const db = getDB();
    const v = validateCategoryBody(req.body || {}, { partial: true });
    if (v.error) return res.status(400).json({ message: v.error });
    if (!Object.keys(v.value).length) return res.status(400).json({ message: "Nothing to update." });
    if (v.value.name) {
      const clash = await db.collection("categories").findOne({ name: v.value.name, _id: { $ne: cid } });
      if (clash) return res.status(409).json({ message: "That category already exists." });
    }
    try {
      const r = await db.collection("categories").updateOne(
        { _id: cid },
        { $set: { ...v.value, updatedAt: new Date() } }
      );
      if (!r.matchedCount) return res.status(404).json({ message: "Category not found." });
    } catch (e) {
      if (e.code === 11000) return res.status(409).json({ message: "That category already exists." });
      throw e;
    }
    const category = await db.collection("categories").findOne({ _id: cid });
    res.json({ message: "Category updated.", category });
  } catch {
    res.status(500).json({ message: "Could not update category." });
  }
});

router.delete("/categories/:id", async (req, res) => {
  const cid = oid(req.params.id);
  if (!cid) return res.status(400).json({ message: "Invalid category id." });
  try {
    const r = await getDB().collection("categories").deleteOne({ _id: cid });
    if (!r.deletedCount) return res.status(404).json({ message: "Category not found." });
    res.json({ message: "Category deleted." });
  } catch {
    res.status(500).json({ message: "Could not delete category." });
  }
});

// GET /api/admin/contact-messages
router.get("/contact-messages", async (req, res) => {
  try {
    const messages = await getDB().collection("contactMessages")
      .find({}).sort({ createdAt: -1 }).limit(200).toArray();
    res.json({ messages, contactMessages: messages });
  } catch {
    res.status(500).json({ message: "Could not load contact messages." });
  }
});

// GET /api/admin/settings — booleans only, never secret values.
router.get("/settings", (req, res) => {
  res.json({
    settings: {
      aiConfigured: Boolean(process.env.AI_API_KEY),
      cloudinaryConfigured: Boolean(
        process.env.CLOUDINARY_CLOUD_NAME && process.env.CLOUDINARY_API_KEY && process.env.CLOUDINARY_API_SECRET
      ),
      emailConfigured: Boolean(process.env.RESEND_API_KEY && process.env.EMAIL_FROM),
      googleConfigured: Boolean(process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET),
      databaseConfigured: Boolean(process.env.MONGO_URI),
    },
  });
});

export default router;
