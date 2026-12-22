import express from "express";
import { getDB } from "../lib/db.js";
import { requireAuth } from "../middleware/auth.js";
import { oid } from "../lib/data.js";
import { createNotification } from "../lib/notify.js";

const router = express.Router();
const TARGETS = { problem: "problems", solution: "solutions", comment: "comments" };

// GET /api/votes/me — my votes (so the UI can show voted state)
router.get("/me", requireAuth, async (req, res) => {
  try {
    const votes = await getDB().collection("votes")
      .find({ userId: String(req.user.id) }).sort({ createdAt: -1 }).limit(500).toArray();
    res.json({ votes });
  } catch {
    res.status(500).json({ message: "Could not load votes." });
  }
});

// POST /api/votes { targetId, targetType, voteType: "helpful" }
router.post("/", requireAuth, async (req, res) => {
  try {
    const db = getDB();
    const { targetId, targetType, voteType } = req.body || {};
    const tid = oid(targetId);
    if (!tid) return res.status(400).json({ message: "Valid targetId is required." });
    if (!TARGETS[targetType]) return res.status(400).json({ message: "Invalid targetType." });
    if (voteType !== undefined && voteType !== "helpful") {
      return res.status(400).json({ message: "Only helpful votes are supported." });
    }
    const target = await db.collection(TARGETS[targetType]).findOne({ _id: tid });
    if (!target) return res.status(404).json({ message: "That content was not found." });
    if (String(target.userId) === String(req.user.id)) {
      return res.status(400).json({ message: "You cannot vote on your own content." });
    }
    const existing = await db.collection("votes").findOne({ userId: String(req.user.id), targetId: tid });
    if (existing) return res.status(409).json({ message: "You already voted on this." });
    let r;
    try {
      r = await db.collection("votes").insertOne({
        userId: String(req.user.id),
        targetId: tid,
        targetType,
        voteType: "helpful",
        createdAt: new Date(),
      });
    } catch (e) {
      if (e.code === 11000) return res.status(409).json({ message: "You already voted on this." });
      throw e;
    }
    const linkProblemId =
      targetType === "problem" ? target._id
      : targetType === "solution" ? target.problemId
      : target.problemId;
    await createNotification(db, {
      userId: target.userId,
      type: "vote",
      title: "Helpful vote",
      body: `${req.user.name || "Someone"} marked your ${targetType} as helpful`,
      link: linkProblemId ? `/problems/${linkProblemId}` : "",
    });
    res.status(201).json({ message: "Vote saved.", id: r.insertedId });
  } catch {
    res.status(500).json({ message: "Could not save vote." });
  }
});

// DELETE /api/votes/:targetId (remove my vote)
router.delete("/:targetId", requireAuth, async (req, res) => {
  const tid = oid(req.params.targetId);
  if (!tid) return res.status(400).json({ message: "Invalid targetId." });
  try {
    const r = await getDB().collection("votes")
      .deleteOne({ userId: String(req.user.id), targetId: tid });
    if (!r.deletedCount) return res.status(404).json({ message: "Vote not found." });
    res.json({ message: "Vote removed." });
  } catch {
    res.status(500).json({ message: "Could not remove vote." });
  }
});

export default router;
