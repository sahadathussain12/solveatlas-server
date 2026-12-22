import express from "express";
import { getDB } from "../lib/db.js";
import { requireAuth } from "../middleware/auth.js";
import { listSolutions, oid } from "../lib/data.js";

const router = express.Router();

// GET /api/saved-solutions — my saved solutions, populated with the
// solution fields plus savedAt.
router.get("/", requireAuth, async (req, res) => {
  try {
    const db = getDB();
    const rows = await db.collection("savedSolutions")
      .find({ userId: String(req.user.id) }).sort({ createdAt: -1 }).limit(100).toArray();
    if (!rows.length) return res.json({ saved: [] });
    const { solutions } = await listSolutions(
      db,
      { _id: { $in: rows.map((r) => r.solutionId) } },
      { sort: "latest", page: 1, limit: 100 }
    );
    const byId = new Map(solutions.map((s) => [String(s._id), s]));
    const saved = rows
      .filter((r) => byId.has(String(r.solutionId)))
      .map((r) => ({ ...byId.get(String(r.solutionId)), solutionId: r.solutionId, savedAt: r.createdAt }));
    res.json({ saved });
  } catch {
    res.status(500).json({ message: "Could not load saved solutions." });
  }
});

// POST /api/saved-solutions { solutionId }
router.post("/", requireAuth, async (req, res) => {
  try {
    const db = getDB();
    const sid = oid(req.body?.solutionId);
    if (!sid) return res.status(400).json({ message: "Valid solutionId is required." });
    const solution = await db.collection("solutions").findOne({ _id: sid });
    if (!solution) return res.status(404).json({ message: "Solution not found." });
    const exists = await db.collection("savedSolutions")
      .findOne({ userId: String(req.user.id), solutionId: sid });
    if (exists) return res.status(409).json({ message: "Already saved." });
    let r;
    try {
      r = await db.collection("savedSolutions")
        .insertOne({ userId: String(req.user.id), solutionId: sid, createdAt: new Date() });
    } catch (e) {
      if (e.code === 11000) return res.status(409).json({ message: "Already saved." });
      throw e;
    }
    res.status(201).json({ message: "Saved.", id: r.insertedId });
  } catch {
    res.status(500).json({ message: "Could not save solution." });
  }
});

// DELETE /api/saved-solutions/:solutionId
router.delete("/:solutionId", requireAuth, async (req, res) => {
  const sid = oid(req.params.solutionId);
  if (!sid) return res.status(400).json({ message: "Invalid solutionId." });
  try {
    const r = await getDB().collection("savedSolutions")
      .deleteOne({ userId: String(req.user.id), solutionId: sid });
    if (!r.deletedCount) return res.status(404).json({ message: "Saved item not found." });
    res.json({ message: "Removed from saved." });
  } catch {
    res.status(500).json({ message: "Could not remove saved solution." });
  }
});

export default router;
