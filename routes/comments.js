import express from "express";
import { getDB } from "../lib/db.js";
import { requireAuth } from "../middleware/auth.js";
import { cleanStr } from "../lib/validate.js";
import { enrichComments, oid } from "../lib/data.js";
import { createNotification } from "../lib/notify.js";

const router = express.Router();

// GET /api/comments?problemId=... or ?solutionId=... (public)
router.get("/", async (req, res) => {
  try {
    const q = {};
    if (req.query.problemId) {
      const pid = oid(req.query.problemId);
      if (!pid) return res.status(400).json({ message: "Invalid problemId." });
      q.problemId = pid;
    }
    if (req.query.solutionId) {
      const sid = oid(req.query.solutionId);
      if (!sid) return res.status(400).json({ message: "Invalid solutionId." });
      q.solutionId = sid;
    }
    if (!q.problemId && !q.solutionId) {
      return res.status(400).json({ message: "problemId or solutionId is required." });
    }
    const db = getDB();
    const comments = await db.collection("comments").find(q).sort({ createdAt: 1 }).limit(200).toArray();
    res.json({ comments: await enrichComments(db, comments) });
  } catch {
    res.status(500).json({ message: "Could not load comments." });
  }
});

// POST /api/comments (login required) { problemId|solutionId, parentId?, text }
router.post("/", requireAuth, async (req, res) => {
  try {
    const db = getDB();
    const body = req.body || {};
    const text = cleanStr(body.text, { field: "Comment", min: 1, max: 2000, required: true });
    if (text.error) return res.status(400).json({ message: text.error });

    const pid = body.problemId ? oid(body.problemId) : null;
    const sid = body.solutionId ? oid(body.solutionId) : null;
    if (!pid && !sid) {
      return res.status(400).json({ message: "This is an example problem. Comment on a real problem, or share your own problem first." });
    }
    let problem = null;
    let solution = null;
    if (pid) {
      problem = await db.collection("problems").findOne({ _id: pid });
      if (!problem) return res.status(404).json({ message: "Problem not found." });
    }
    if (sid) {
      solution = await db.collection("solutions").findOne({ _id: sid });
      if (!solution) return res.status(404).json({ message: "Solution not found." });
    }

    let parent = null;
    if (body.parentId) {
      const parentId = oid(body.parentId);
      if (!parentId) return res.status(400).json({ message: "Invalid parentId." });
      parent = await db.collection("comments").findOne({ _id: parentId });
      if (!parent) return res.status(404).json({ message: "Parent comment not found." });
      const sameTarget =
        (pid && parent.problemId && String(parent.problemId) === String(pid)) ||
        (sid && parent.solutionId && String(parent.solutionId) === String(sid));
      if (!sameTarget) return res.status(400).json({ message: "Reply must belong to the same problem or solution." });
    }

    const doc = {
      problemId: pid,
      solutionId: sid,
      parentId: parent ? parent._id : null,
      userId: String(req.user.id),
      authorName: req.user.name || "SolveAtlas user",
      text: text.value,
      createdAt: new Date(),
      updatedAt: new Date(),
    };
    const r = await db.collection("comments").insertOne(doc);

    const linkProblemId = pid || solution?.problemId;
    const link = linkProblemId ? `/problems/${linkProblemId}` : "";
    const notifyTo = new Set();
    if (parent && String(parent.userId) !== String(req.user.id)) notifyTo.add(String(parent.userId));
    const ownerId = problem?.userId || solution?.userId;
    if (ownerId && String(ownerId) !== String(req.user.id)) notifyTo.add(String(ownerId));
    for (const userId of notifyTo) {
      await createNotification(db, {
        userId,
        type: "comment",
        title: parent && userId === String(parent.userId) ? "Reply to your comment" : "New comment",
        body: `${req.user.name || "Someone"} commented${problem ? ` on "${problem.title}"` : ""}`,
        link,
      });
    }
    res.status(201).json({ message: "Comment posted.", id: r.insertedId, comment: { ...doc, _id: r.insertedId } });
  } catch {
    res.status(500).json({ message: "Could not post comment." });
  }
});

// PATCH /api/comments/:id (own only)
router.patch("/:id", requireAuth, async (req, res) => {
  const cid = oid(req.params.id);
  if (!cid) return res.status(400).json({ message: "Invalid comment id." });
  const text = cleanStr(req.body?.text, { field: "Comment", min: 1, max: 2000, required: true });
  if (text.error) return res.status(400).json({ message: text.error });
  try {
    const db = getDB();
    const existing = await db.collection("comments").findOne({ _id: cid });
    if (!existing) return res.status(404).json({ message: "Comment not found." });
    if (String(existing.userId) !== String(req.user.id)) {
      return res.status(403).json({ message: "You can only edit your own comment." });
    }
    await db.collection("comments").updateOne(
      { _id: cid },
      { $set: { text: text.value, updatedAt: new Date() } }
    );
    res.json({ message: "Comment updated.", comment: { ...existing, text: text.value } });
  } catch {
    res.status(500).json({ message: "Could not update comment." });
  }
});

// DELETE /api/comments/:id (own only; replies go with it)
router.delete("/:id", requireAuth, async (req, res) => {
  const cid = oid(req.params.id);
  if (!cid) return res.status(400).json({ message: "Invalid comment id." });
  try {
    const db = getDB();
    const existing = await db.collection("comments").findOne({ _id: cid });
    if (!existing) return res.status(404).json({ message: "Comment not found." });
    if (String(existing.userId) !== String(req.user.id)) {
      return res.status(403).json({ message: "You can only delete your own comment." });
    }
    const replies = await db.collection("comments").find({ parentId: cid }).project({ _id: 1 }).toArray();
    const ids = [cid, ...replies.map((r) => r._id)];
    await Promise.all([
      db.collection("comments").deleteMany({ _id: { $in: ids } }),
      db.collection("votes").deleteMany({ targetId: { $in: ids } }),
      db.collection("reports").deleteMany({ targetId: { $in: ids } }),
    ]);
    res.json({ message: "Comment deleted." });
  } catch {
    res.status(500).json({ message: "Could not delete comment." });
  }
});

export default router;
