import express from "express";
import { ObjectId } from "mongodb";
import { getDB } from "../lib/db.js";
import { requireAuth } from "../middleware/auth.js";

const router = express.Router();
const TARGET_TYPES = ["problem", "solution", "comment"];

// POST /api/votes  { targetId, targetType, voteType: "helpful" }
// Unique index on (userId, targetId) stops duplicate votes.
router.post("/", requireAuth, async (req, res) => {
  const { targetId, targetType, voteType } = req.body || {};
  if (!ObjectId.isValid(targetId || "")) return res.status(400).json({ message: "Valid targetId is required." });
  if (!TARGET_TYPES.includes(targetType)) return res.status(400).json({ message: "Invalid targetType." });
  if (voteType !== "helpful") return res.status(400).json({ message: "Only helpful votes are supported." });
  try {
    const doc = { userId: req.user.id, targetId: new ObjectId(targetId), targetType, voteType, createdAt: new Date() };
    const r = await getDB().collection("votes").insertOne(doc);
    res.status(201).json({ message: "Vote saved.", id: r.insertedId });
  } catch (e) {
    if (e.code === 11000) return res.status(409).json({ message: "You already voted on this." });
    res.status(500).json({ message: "Could not save vote." });
  }
});

// DELETE /api/votes/:targetId  (remove my vote)
router.delete("/:targetId", requireAuth, async (req, res) => {
  if (!ObjectId.isValid(req.params.targetId)) return res.status(400).json({ message: "Invalid targetId." });
  const r = await getDB().collection("votes").deleteOne({ userId: req.user.id, targetId: new ObjectId(req.params.targetId) });
  if (!r.deletedCount) return res.status(404).json({ message: "Vote not found." });
  res.json({ message: "Vote removed." });
});

export default router;
