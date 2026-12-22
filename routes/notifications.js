import express from "express";
import { getDB } from "../lib/db.js";
import { requireAuth } from "../middleware/auth.js";
import { oid } from "../lib/data.js";

const router = express.Router();

// GET /api/notifications — mine, newest first, with unread count.
router.get("/", requireAuth, async (req, res) => {
  try {
    const db = getDB();
    const [notifications, unread] = await Promise.all([
      db.collection("notifications")
        .find({ userId: String(req.user.id) }).sort({ createdAt: -1 }).limit(50).toArray(),
      db.collection("notifications")
        .countDocuments({ userId: String(req.user.id), isRead: { $ne: true } }),
    ]);
    res.json({ notifications, unread });
  } catch {
    res.status(500).json({ message: "Could not load notifications." });
  }
});

// PATCH /api/notifications/read-all
router.patch("/read-all", requireAuth, async (req, res) => {
  try {
    await getDB().collection("notifications").updateMany(
      { userId: String(req.user.id), isRead: { $ne: true } },
      { $set: { isRead: true } }
    );
    res.json({ message: "All notifications marked as read." });
  } catch {
    res.status(500).json({ message: "Could not update notifications." });
  }
});

// PATCH /api/notifications/:id/read
router.patch("/:id/read", requireAuth, async (req, res) => {
  const nid = oid(req.params.id);
  if (!nid) return res.status(400).json({ message: "Invalid notification id." });
  try {
    const r = await getDB().collection("notifications").updateOne(
      { _id: nid, userId: String(req.user.id) },
      { $set: { isRead: true } }
    );
    if (!r.matchedCount) return res.status(404).json({ message: "Notification not found." });
    res.json({ message: "Marked as read." });
  } catch {
    res.status(500).json({ message: "Could not update notification." });
  }
});

export default router;
