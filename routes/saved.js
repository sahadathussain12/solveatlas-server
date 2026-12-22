import express from "express";
import { ObjectId } from "mongodb";
import { getDB } from "../lib/db.js";
import { requireAuth } from "../middleware/auth.js";

const router = express.Router();

// GET /api/saved-solutions  (my saved list, login required)
router.get("/", requireAuth, async (req, res) => {
  const saved = await getDB().collection("savedSolutions")
    .find({ userId: req.user.id }).sort({ createdAt: -1 }).limit(100).toArray();
  res.json({ saved });
});

// POST /api/saved-solutions  { solutionId }
router.post("/", requireAuth, async (req, res) => {
  const { solutionId } = req.body || {};
  if (!ObjectId.isValid(solutionId || "")) return res.status(400).json({ message: "Valid solutionId is required." });
  const exists = await getDB().collection("savedSolutions")
    .findOne({ userId: req.user.id, solutionId: new ObjectId(solutionId) });
  if (exists) return res.status(409).json({ message: "Already saved." });
  const r = await getDB().collection("savedSolutions")
    .insertOne({ userId: req.user.id, solutionId: new ObjectId(solutionId), createdAt: new Date() });
  res.status(201).json({ message: "Saved.", id: r.insertedId });
});

// DELETE /api/saved-solutions/:solutionId
router.delete("/:solutionId", requireAuth, async (req, res) => {
  if (!ObjectId.isValid(req.params.solutionId)) return res.status(400).json({ message: "Invalid solutionId." });
  const r = await getDB().collection("savedSolutions")
    .deleteOne({ userId: req.user.id, solutionId: new ObjectId(req.params.solutionId) });
  if (!r.deletedCount) return res.status(404).json({ message: "Saved item not found." });
  res.json({ message: "Removed from saved." });
});

export default router;
