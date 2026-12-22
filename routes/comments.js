import express from "express";
import { ObjectId } from "mongodb";
import { getDB } from "../lib/db.js";
import { requireAuth } from "../middleware/auth.js";

const router = express.Router();

// GET /api/comments?problemId=...  (public)
router.get("/", async (req, res) => {
  try {
    const q = {};
    if (req.query.problemId && ObjectId.isValid(req.query.problemId)) q.problemId = new ObjectId(req.query.problemId);
    if (req.query.solutionId && ObjectId.isValid(req.query.solutionId)) q.solutionId = new ObjectId(req.query.solutionId);
    const comments = await getDB().collection("comments").find(q).sort({ createdAt: 1 }).limit(100).toArray();
    res.json({ comments });
  } catch { res.status(500).json({ message: "Could not load comments." }); }
});

// POST /api/comments  (login required)
router.post("/", requireAuth, async (req, res) => {
  const { problemId, solutionId, parentId, text } = req.body || {};
  if (!text || text.trim().length < 2) return res.status(400).json({ message: "Comment is too short." });
  if (text.length > 1000) return res.status(400).json({ message: "Comment is too long (max 1000 characters)." });
  if (!ObjectId.isValid(problemId || "") && !ObjectId.isValid(solutionId || ""))
    return res.status(400).json({ message: "This is an example problem. Comment on a real problem, or share your own problem first." });
  const doc = {
    problemId: ObjectId.isValid(problemId || "") ? new ObjectId(problemId) : null,
    solutionId: ObjectId.isValid(solutionId || "") ? new ObjectId(solutionId) : null,
    parentId: ObjectId.isValid(parentId || "") ? new ObjectId(parentId) : null,
    userId: req.user.id,
    authorName: req.user.name || "SolveAtlas user",
    text: text.trim(),
    createdAt: new Date(),
  };
  const r = await getDB().collection("comments").insertOne(doc);
  res.status(201).json({ message: "Comment posted.", id: r.insertedId });
});

// DELETE /api/comments/:id  (owner only; admin check added with real session)
router.delete("/:id", requireAuth, async (req, res) => {
  if (!ObjectId.isValid(req.params.id)) return res.status(400).json({ message: "Invalid comment id." });
  const r = await getDB().collection("comments").deleteOne({ _id: new ObjectId(req.params.id), userId: req.user.id });
  if (!r.deletedCount) return res.status(404).json({ message: "Comment not found or not yours." });
  res.json({ message: "Comment deleted." });
});

export default router;
