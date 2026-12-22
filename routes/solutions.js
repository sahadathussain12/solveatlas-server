import express from "express";
import { getDB } from "../lib/db.js";
import { requireAuth } from "../middleware/auth.js";
import { cleanStr, validateImageUrls, parsePage } from "../lib/validate.js";
import { listSolutions, deleteSolutionCascade, oid } from "../lib/data.js";
import { createNotification } from "../lib/notify.js";

const router = express.Router();
const OUTCOMES = {
  worked: "worked",
  partially: "partially-worked",
  did_not_work: "did-not-work",
};

// steps may arrive as a string or an array of strings; stored as one
// newline-joined string.
function normalizeSteps(steps) {
  if (steps === undefined || steps === null) return { value: "" };
  if (Array.isArray(steps)) {
    if (steps.length > 30) return { error: "Use at most 30 steps." };
    const lines = [];
    for (const s of steps) {
      if (typeof s !== "string") return { error: "Each step must be text." };
      if (s.trim()) lines.push(s.trim());
    }
    const joined = lines.join("\n");
    if (joined.length > 5000) return { error: "Steps are too long (max 5000 characters)." };
    return { value: joined };
  }
  return cleanStr(steps, { field: "Steps", max: 5000 });
}

function validateSolutionBody(body, { partial = false } = {}) {
  const out = {};
  const has = (k) => body[k] !== undefined;
  if (!partial || has("description")) {
    const r = cleanStr(body.description, { field: "Solution", min: 10, max: 5000, required: true });
    if (r.error) return r;
    out.description = r.value;
  }
  if (!partial || has("steps")) {
    const r = normalizeSteps(body.steps);
    if (r.error) return r;
    out.steps = r.value;
  }
  for (const [key, field, max] of [
    ["estimatedTime", "Estimated time", 100],
    ["estimatedCost", "Estimated cost", 100],
    ["risks", "Risks", 1000],
  ]) {
    if (!partial || has(key)) {
      const r = cleanStr(body[key], { field, max });
      if (r.error) return r;
      out[key] = r.value;
    }
  }
  if (!partial || has("imageUrls") || has("images")) {
    const r = validateImageUrls(body);
    if (r.error) return r;
    out.imageUrls = r.value;
  }
  return { value: out };
}

// GET /api/solutions?problemId&sort=helpful|latest&featured=1&limit&page
router.get("/", async (req, res) => {
  try {
    const match = {};
    if (req.query.problemId) {
      const pid = oid(req.query.problemId);
      if (!pid) return res.status(400).json({ message: "Invalid problemId." });
      match.problemId = pid;
    }
    const featured = req.query.featured === "1" || req.query.featured === "true";
    const sort = req.query.sort === "helpful" || featured ? "helpful" : "latest";
    const { page, limit } = parsePage(req.query);
    const result = await listSolutions(getDB(), match, { sort, page, limit });
    res.json(result);
  } catch {
    res.status(500).json({ message: "Could not load solutions." });
  }
});

// POST /api/solutions (login required)
router.post("/", requireAuth, async (req, res) => {
  try {
    const db = getDB();
    const body = req.body || {};
    const pid = oid(body.problemId);
    if (!pid) return res.status(400).json({ message: "Valid problemId is required." });
    const problem = await db.collection("problems").findOne({ _id: pid });
    if (!problem) return res.status(404).json({ message: "Problem not found." });
    const v = validateSolutionBody(body);
    if (v.error) return res.status(400).json({ message: v.error });
    const doc = {
      ...v.value,
      problemId: pid,
      userId: String(req.user.id),
      verificationStatus: "proposed",
      outcome: null,
      createdAt: new Date(),
      updatedAt: new Date(),
    };
    const r = await db.collection("solutions").insertOne(doc);
    if (String(problem.userId) !== String(req.user.id)) {
      await createNotification(db, {
        userId: problem.userId,
        type: "solution",
        title: "New solution on your problem",
        body: `${req.user.name || "Someone"} suggested a solution for "${problem.title}"`,
        link: `/problems/${problem._id}`,
      });
    }
    res.status(201).json({ message: "Solution posted.", id: r.insertedId, solution: { ...doc, _id: r.insertedId } });
  } catch {
    res.status(500).json({ message: "Could not post solution." });
  }
});

// PATCH /api/solutions/:id/outcome — problem owner only. This is the
// core promise: the owner confirms whether the solution actually worked.
router.patch("/:id/outcome", requireAuth, async (req, res) => {
  const sid = oid(req.params.id);
  if (!sid) return res.status(400).json({ message: "Invalid solution id." });
  const outcome = req.body?.outcome;
  if (!Object.prototype.hasOwnProperty.call(OUTCOMES, outcome)) {
    return res.status(400).json({ message: "Outcome must be worked, partially or did_not_work." });
  }
  try {
    const db = getDB();
    const solution = await db.collection("solutions").findOne({ _id: sid });
    if (!solution) return res.status(404).json({ message: "Solution not found." });
    const problem = await db.collection("problems").findOne({ _id: solution.problemId });
    if (!problem) return res.status(404).json({ message: "Problem not found." });
    if (String(problem.userId) !== String(req.user.id)) {
      return res.status(403).json({ message: "Only the problem owner can mark the outcome." });
    }
    const verificationStatus = OUTCOMES[outcome];
    await db.collection("solutions").updateOne(
      { _id: sid },
      { $set: { outcome, verificationStatus, outcomeAt: new Date(), updatedAt: new Date() } }
    );
    await db.collection("problems").updateOne(
      { _id: problem._id },
      { $set: { status: outcome === "worked" ? "solved" : "open", updatedAt: new Date() } }
    );
    if (String(solution.userId) !== String(req.user.id)) {
      const label = outcome === "worked" ? "worked" : outcome === "partially" ? "partially worked" : "did not work";
      await createNotification(db, {
        userId: solution.userId,
        type: "outcome",
        title: "Outcome on your solution",
        body: `The problem owner marked your solution as: ${label} ("${problem.title}")`,
        link: `/problems/${problem._id}`,
      });
    }
    res.json({
      message: "Outcome saved.",
      solution: { ...solution, outcome, verificationStatus },
      problemStatus: outcome === "worked" ? "solved" : "open",
    });
  } catch {
    res.status(500).json({ message: "Could not save outcome." });
  }
});

// PATCH /api/solutions/:id (own only)
router.patch("/:id", requireAuth, async (req, res) => {
  const sid = oid(req.params.id);
  if (!sid) return res.status(400).json({ message: "Invalid solution id." });
  try {
    const db = getDB();
    const existing = await db.collection("solutions").findOne({ _id: sid });
    if (!existing) return res.status(404).json({ message: "Solution not found." });
    if (String(existing.userId) !== String(req.user.id)) {
      return res.status(403).json({ message: "You can only edit your own solution." });
    }
    const v = validateSolutionBody(req.body || {}, { partial: true });
    if (v.error) return res.status(400).json({ message: v.error });
    if (!Object.keys(v.value).length) return res.status(400).json({ message: "Nothing to update." });
    await db.collection("solutions").updateOne(
      { _id: sid },
      { $set: { ...v.value, updatedAt: new Date() } }
    );
    const updated = await db.collection("solutions").findOne({ _id: sid });
    res.json({ message: "Solution updated.", solution: updated });
  } catch {
    res.status(500).json({ message: "Could not update solution." });
  }
});

// DELETE /api/solutions/:id (own only, cascades)
router.delete("/:id", requireAuth, async (req, res) => {
  const sid = oid(req.params.id);
  if (!sid) return res.status(400).json({ message: "Invalid solution id." });
  try {
    const db = getDB();
    const existing = await db.collection("solutions").findOne({ _id: sid });
    if (!existing) return res.status(404).json({ message: "Solution not found." });
    if (String(existing.userId) !== String(req.user.id)) {
      return res.status(403).json({ message: "You can only delete your own solution." });
    }
    await deleteSolutionCascade(db, sid);
    res.json({ message: "Solution deleted." });
  } catch {
    res.status(500).json({ message: "Could not delete solution." });
  }
});

export default router;
