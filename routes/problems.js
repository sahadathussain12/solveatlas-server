import express from "express";
import { getDB } from "../lib/db.js";
import { requireAuth } from "../middleware/auth.js";
import {
  cleanStr, validateTags, validateImageUrls, validateCountry,
  isDefaultCategory, parsePage, escapeRegex,
} from "../lib/validate.js";
import { listProblems, getProblemWithCounts, deleteProblemCascade, oid } from "../lib/data.js";

const router = express.Router();
const SORTS = ["latest", "trending", "unanswered", "helpful"];
const STATUSES = ["open", "solved", "closed"];

// Category must be a default or an admin-created DB category.
async function validCategory(db, category) {
  if (typeof category !== "string" || !category.trim()) return false;
  if (isDefaultCategory(category)) return true;
  const found = await db.collection("categories").findOne({ name: category });
  return !!found;
}

// Validate problem fields. partial=true for PATCH (only sent fields).
async function validateProblemBody(db, body, { partial = false } = {}) {
  const out = {};
  const has = (k) => body[k] !== undefined;
  if (!partial || has("title")) {
    const r = cleanStr(body.title, { field: "Title", min: 5, max: 140, required: true });
    if (r.error) return r;
    out.title = r.value;
  }
  if (!partial || has("description")) {
    const r = cleanStr(body.description, { field: "Description", min: 20, max: 5000, required: true });
    if (r.error) return r;
    out.description = r.value;
  }
  if (!partial || has("category")) {
    if (!(await validCategory(db, body.category))) return { error: "Choose a valid category." };
    out.category = body.category;
  }
  if (!partial || has("country")) {
    const r = validateCountry(body.country, { required: !partial });
    if (r.error) return r;
    if (r.value) out.country = r.value;
    else if (!partial) out.country = r.value;
  }
  if (!partial || has("tags")) {
    const r = validateTags(body.tags);
    if (r.error) return r;
    out.tags = r.value;
  }
  if (!partial || has("attemptedSolutions")) {
    const r = cleanStr(body.attemptedSolutions, { field: "Attempted solutions", max: 2000 });
    if (r.error) return r;
    out.attemptedSolutions = r.value;
  }
  if (!partial || has("imageUrls") || has("images")) {
    const r = validateImageUrls(body);
    if (r.error) return r;
    out.imageUrls = r.value;
  }
  if (partial && has("status")) {
    const s = typeof body.status === "string" ? body.status.toLowerCase() : "";
    if (!STATUSES.includes(s)) return { error: "Status must be open, solved or closed." };
    out.status = s;
  }
  return { value: out };
}

// GET /api/problems?search&category&country&sort&page&limit
router.get("/", async (req, res) => {
  try {
    const match = {};
    if (typeof req.query.category === "string" && req.query.category) match.category = req.query.category;
    if (typeof req.query.country === "string" && req.query.country) match.country = req.query.country;
    if (typeof req.query.search === "string" && req.query.search.trim()) {
      const rx = new RegExp(escapeRegex(req.query.search.trim().slice(0, 100)), "i");
      match.$or = [{ title: rx }, { description: rx }, { tags: rx }];
    }
    const sort = SORTS.includes(req.query.sort) ? req.query.sort : "latest";
    const { page, limit } = parsePage(req.query);
    const result = await listProblems(getDB(), match, { sort, page, limit });
    res.json(result);
  } catch {
    res.status(500).json({ message: "Could not load problems." });
  }
});

// GET /api/problems/:id
router.get("/:id", async (req, res) => {
  if (!oid(req.params.id)) return res.status(400).json({ message: "Invalid problem id." });
  try {
    const problem = await getProblemWithCounts(getDB(), req.params.id);
    if (!problem) return res.status(404).json({ message: "Problem not found." });
    res.json({ problem });
  } catch {
    res.status(500).json({ message: "Could not load problem." });
  }
});

// POST /api/problems (login required)
router.post("/", requireAuth, async (req, res) => {
  try {
    const db = getDB();
    const v = await validateProblemBody(db, req.body || {});
    if (v.error) return res.status(400).json({ message: v.error });
    const doc = {
      ...v.value,
      userId: String(req.user.id),
      status: "open",
      createdAt: new Date(),
      updatedAt: new Date(),
    };
    const r = await db.collection("problems").insertOne(doc);
    const problem = await getProblemWithCounts(db, r.insertedId);
    res.status(201).json({ message: "Problem posted.", id: r.insertedId, problem });
  } catch {
    res.status(500).json({ message: "Could not post problem." });
  }
});

// PATCH /api/problems/:id (owner only)
router.patch("/:id", requireAuth, async (req, res) => {
  const pid = oid(req.params.id);
  if (!pid) return res.status(400).json({ message: "Invalid problem id." });
  try {
    const db = getDB();
    const existing = await db.collection("problems").findOne({ _id: pid });
    if (!existing) return res.status(404).json({ message: "Problem not found." });
    if (String(existing.userId) !== String(req.user.id)) {
      return res.status(403).json({ message: "You can only edit your own problem." });
    }
    const v = await validateProblemBody(db, req.body || {}, { partial: true });
    if (v.error) return res.status(400).json({ message: v.error });
    if (!Object.keys(v.value).length) return res.status(400).json({ message: "Nothing to update." });
    await db.collection("problems").updateOne(
      { _id: pid },
      { $set: { ...v.value, updatedAt: new Date() } }
    );
    const problem = await getProblemWithCounts(db, pid);
    res.json({ message: "Problem updated.", problem });
  } catch {
    res.status(500).json({ message: "Could not update problem." });
  }
});

// DELETE /api/problems/:id (owner only, cascades)
router.delete("/:id", requireAuth, async (req, res) => {
  const pid = oid(req.params.id);
  if (!pid) return res.status(400).json({ message: "Invalid problem id." });
  try {
    const db = getDB();
    const existing = await db.collection("problems").findOne({ _id: pid });
    if (!existing) return res.status(404).json({ message: "Problem not found." });
    if (String(existing.userId) !== String(req.user.id)) {
      return res.status(403).json({ message: "You can only delete your own problem." });
    }
    await deleteProblemCascade(db, pid);
    res.json({ message: "Problem deleted." });
  } catch {
    res.status(500).json({ message: "Could not delete problem." });
  }
});

export default router;
