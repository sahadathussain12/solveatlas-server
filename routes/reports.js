import express from "express";
import { ObjectId } from "mongodb";
import { getDB } from "../lib/db.js";
import { requireAuth, adminOnly } from "../middleware/auth.js";

const router = express.Router();
const TARGET_TYPES = ["problem", "solution", "comment", "user"];

// POST /api/reports  { targetId, targetType, reason, description }
router.post("/", requireAuth, async (req, res) => {
  const { targetId, targetType, reason, description } = req.body || {};
  if (!ObjectId.isValid(targetId || "")) return res.status(400).json({ message: "Valid targetId is required." });
  if (!TARGET_TYPES.includes(targetType)) return res.status(400).json({ message: "Invalid targetType." });
  if (!reason || reason.trim().length < 3) return res.status(400).json({ message: "Please give a reason." });
  const doc = {
    reporterId: req.user.id,
    targetId: new ObjectId(targetId),
    targetType,
    reason: reason.trim(),
    description: (description || "").slice(0, 1000),
    status: "pending",
    reviewedBy: null,
    createdAt: new Date(),
  };
  const r = await getDB().collection("reports").insertOne(doc);
  res.status(201).json({ message: "Report sent. Moderators will review it.", id: r.insertedId });
});

// GET /api/reports  (admin only)
router.get("/", requireAuth, adminOnly, async (req, res) => {
  const reports = await getDB().collection("reports").find({}).sort({ createdAt: -1 }).limit(100).toArray();
  res.json({ reports });
});

// PATCH /api/reports/:id  { status: "resolved" | "rejected" }  (admin only)
router.patch("/:id", requireAuth, adminOnly, async (req, res) => {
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
