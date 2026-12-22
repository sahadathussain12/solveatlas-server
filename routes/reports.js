import express from "express";
import { getDB } from "../lib/db.js";
import { requireAuth, adminOnly } from "../middleware/auth.js";
import { cleanStr } from "../lib/validate.js";
import { findUserById, oid } from "../lib/data.js";

const router = express.Router();
const TARGETS = { problem: "problems", solution: "solutions", comment: "comments" };

// POST /api/reports { targetId, targetType, reason, description? }
router.post("/", requireAuth, async (req, res) => {
  try {
    const db = getDB();
    const body = req.body || {};
    const targetType = body.targetType;
    if (!TARGETS[targetType] && targetType !== "user") {
      return res.status(400).json({ message: "Invalid targetType." });
    }
    const reason = cleanStr(body.reason, { field: "Reason", min: 3, max: 200, required: true });
    if (reason.error) return res.status(400).json({ message: reason.error });
    const description = cleanStr(body.description, { field: "Description", max: 1000 });
    if (description.error) return res.status(400).json({ message: description.error });

    let targetId;
    if (targetType === "user") {
      if (typeof body.targetId !== "string" || !body.targetId) {
        return res.status(400).json({ message: "Valid targetId is required." });
      }
      const user = await findUserById(db, body.targetId);
      if (!user) return res.status(404).json({ message: "That user was not found." });
      if (String(user._id) === String(req.user.id)) {
        return res.status(400).json({ message: "You cannot report yourself." });
      }
      targetId = String(user._id);
    } else {
      targetId = oid(body.targetId);
      if (!targetId) return res.status(400).json({ message: "Valid targetId is required." });
      const target = await db.collection(TARGETS[targetType]).findOne({ _id: targetId });
      if (!target) return res.status(404).json({ message: "That content was not found." });
    }

    const duplicate = await db.collection("reports").findOne({
      reporterId: String(req.user.id),
      targetId,
      targetType,
      status: "pending",
    });
    if (duplicate) return res.status(409).json({ message: "You already reported this. Moderators will review it." });

    const doc = {
      reporterId: String(req.user.id),
      targetId,
      targetType,
      reason: reason.value,
      description: description.value,
      status: "pending",
      reviewedBy: null,
      createdAt: new Date(),
    };
    const r = await db.collection("reports").insertOne(doc);
    res.status(201).json({ message: "Report sent. Moderators will review it.", id: r.insertedId });
  } catch {
    res.status(500).json({ message: "Could not send report." });
  }
});

// GET /api/reports (admin only; main admin list is /api/admin/reports)
router.get("/", requireAuth, adminOnly, async (req, res) => {
  try {
    const reports = await getDB().collection("reports").find({}).sort({ createdAt: -1 }).limit(100).toArray();
    res.json({ reports });
  } catch {
    res.status(500).json({ message: "Could not load reports." });
  }
});

// PATCH /api/reports/:id { status: "resolved" | "rejected" } (admin only)
router.patch("/:id", requireAuth, adminOnly, async (req, res) => {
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

export default router;
