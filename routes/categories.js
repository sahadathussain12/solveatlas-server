import express from "express";
import { getDB } from "../lib/db.js";
import { DEFAULT_CATEGORIES } from "../lib/validate.js";

const router = express.Router();

// GET /api/categories — DB categories if an admin created any, else the
// 8 defaults. problemCount is always the real count from problems.
router.get("/", async (req, res) => {
  try {
    const db = getDB();
    const [stored, counts] = await Promise.all([
      db.collection("categories").find({}).sort({ createdAt: 1 }).toArray(),
      db.collection("problems").aggregate([
        { $group: { _id: "$category", n: { $sum: 1 } } },
      ]).toArray(),
    ]);
    const countByName = new Map(counts.map((c) => [c._id, c.n]));
    const base = stored.length
      ? stored.map((c) => ({
          _id: c._id,
          name: c.name,
          icon: c.icon || "📌",
          desc: c.desc || c.description || "",
        }))
      : DEFAULT_CATEGORIES;
    const categories = base.map((c) => ({ ...c, problemCount: countByName.get(c.name) || 0 }));
    res.json({ categories });
  } catch {
    res.status(500).json({ message: "Could not load categories." });
  }
});

export default router;
