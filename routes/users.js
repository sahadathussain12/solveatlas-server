import express from "express";
import { getDB } from "../lib/db.js";
import { requireAuth } from "../middleware/auth.js";
import {
  cleanStr, validateCountry, validateUsername, validateWebsite, parsePage,
} from "../lib/validate.js";
import {
  findUserById, userIdQuery, listProblems, listSolutions, oid,
} from "../lib/data.js";

const router = express.Router();

const profileOf = (u, { includeEmail = false } = {}) => ({
  id: String(u._id),
  name: u.name || "",
  ...(includeEmail ? { email: u.email || "" } : {}),
  role: u.role || "user",
  image: u.image || "",
  bio: u.bio || "",
  country: u.country || "",
  username: u.username || "",
  website: u.website || "",
  isExpert: !!u.isExpert,
  createdAt: u.createdAt || null,
});

async function countsFor(db, userId) {
  const uid = String(userId);
  const [problems, solutions, saved, votes, notificationsUnread] = await Promise.all([
    db.collection("problems").countDocuments({ userId: uid }),
    db.collection("solutions").countDocuments({ userId: uid }),
    db.collection("savedSolutions").countDocuments({ userId: uid }),
    db.collection("votes").countDocuments({ userId: uid }),
    db.collection("notifications").countDocuments({ userId: uid, isRead: { $ne: true } }),
  ]);
  return { problems, solutions, saved, votes, notificationsUnread };
}

// GET /api/users/me
router.get("/me", requireAuth, async (req, res) => {
  try {
    const db = getDB();
    const user = (await findUserById(db, req.user.id)) || req.user;
    const counts = await countsFor(db, req.user.id);
    res.json({
      user: profileOf({ ...user, _id: user._id ?? req.user.id }, { includeEmail: true }),
      counts,
    });
  } catch {
    res.status(500).json({ message: "Could not load your profile." });
  }
});

// PATCH /api/users/me { name?, bio?, country?, username?, website? }
router.patch("/me", requireAuth, async (req, res) => {
  try {
    const db = getDB();
    const body = req.body || {};
    const update = {};
    const unset = {};
    if (body.name !== undefined) {
      const r = cleanStr(body.name, { field: "Name", min: 2, max: 80, required: true });
      if (r.error) return res.status(400).json({ message: r.error });
      update.name = r.value;
    }
    if (body.bio !== undefined) {
      const r = cleanStr(body.bio, { field: "Bio", max: 500 });
      if (r.error) return res.status(400).json({ message: r.error });
      update.bio = r.value;
    }
    if (body.country !== undefined) {
      const r = validateCountry(body.country);
      if (r.error) return res.status(400).json({ message: r.error });
      update.country = r.value;
    }
    if (body.website !== undefined) {
      const r = validateWebsite(body.website);
      if (r.error) return res.status(400).json({ message: r.error });
      update.website = r.value;
    }
    if (body.username !== undefined && body.username !== "") {
      const r = validateUsername(body.username);
      if (r.error) return res.status(400).json({ message: r.error });
      const taken = await db.collection("user").findOne({ username: r.value });
      if (taken && String(taken._id) !== String(req.user.id)) {
        return res.status(409).json({ message: "That username is already taken." });
      }
      update.username = r.value;
    } else if (body.username === "") {
      // $unset, not "": empty string would collide with the unique index.
      unset.username = "";
    }
    if (!Object.keys(update).length && !Object.keys(unset).length) {
      return res.status(400).json({ message: "Nothing to update." });
    }
    update.updatedAt = new Date();
    try {
      const ops = { $set: update };
      if (Object.keys(unset).length) ops.$unset = unset;
      const r = await db.collection("user").updateOne(userIdQuery(req.user.id), ops);
      if (!r.matchedCount) return res.status(404).json({ message: "User not found." });
    } catch (e) {
      if (e.code === 11000) return res.status(409).json({ message: "That username is already taken." });
      throw e;
    }
    const user = await findUserById(db, req.user.id);
    res.json({ message: "Profile updated.", user: profileOf(user, { includeEmail: true }) });
  } catch {
    res.status(500).json({ message: "Could not update profile." });
  }
});

// GET /api/users/me/problems
router.get("/me/problems", requireAuth, async (req, res) => {
  try {
    const { page, limit } = parsePage(req.query, { defaultLimit: 20 });
    const result = await listProblems(
      getDB(), { userId: String(req.user.id) }, { sort: "latest", page, limit }
    );
    res.json(result);
  } catch {
    res.status(500).json({ message: "Could not load your problems." });
  }
});

// GET /api/users/me/solutions
router.get("/me/solutions", requireAuth, async (req, res) => {
  try {
    const { page, limit } = parsePage(req.query, { defaultLimit: 20 });
    const result = await listSolutions(
      getDB(), { userId: String(req.user.id) }, { sort: "latest", page, limit }
    );
    res.json(result);
  } catch {
    res.status(500).json({ message: "Could not load your solutions." });
  }
});

// GET /api/users/experts — only real experts (admin sets isExpert).
router.get("/experts", async (req, res) => {
  try {
    const db = getDB();
    const experts = await db.collection("user")
      .find({ $or: [{ isExpert: true }, { role: "expert" }], disabled: { $ne: true } })
      .sort({ createdAt: 1 }).limit(100).toArray();
    const withCounts = await Promise.all(experts.map(async (u) => ({
      id: String(u._id),
      name: u.name || "",
      username: u.username || "",
      bio: u.bio || "",
      country: u.country || "",
      image: u.image || "",
      solutionCount: await db.collection("solutions").countDocuments({ userId: String(u._id) }),
    })));
    res.json({ experts: withCounts });
  } catch {
    res.status(500).json({ message: "Could not load experts." });
  }
});

// GET /api/users/:username — public profile (username or user id).
// Email is never included.
router.get("/:username", async (req, res) => {
  try {
    const db = getDB();
    const key = req.params.username;
    let user = await db.collection("user").findOne({ username: key.toLowerCase() });
    if (!user) user = await findUserById(db, key);
    if (!user || user.disabled) return res.status(404).json({ message: "User not found." });
    const uid = String(user._id);
    const [problemsResult, solutionsResult, counts] = await Promise.all([
      listProblems(db, { userId: uid }, { sort: "latest", page: 1, limit: 20 }),
      listSolutions(db, { userId: uid }, { sort: "helpful", page: 1, limit: 20 }),
      countsFor(db, uid),
    ]);
    res.json({
      user: profileOf(user),
      problems: problemsResult.problems,
      solutions: solutionsResult.solutions,
      counts: { problems: counts.problems, solutions: counts.solutions },
    });
  } catch {
    res.status(500).json({ message: "Could not load profile." });
  }
});

export default router;
