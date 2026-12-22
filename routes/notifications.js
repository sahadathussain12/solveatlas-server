import express from "express";
import { ObjectId } from "mongodb";
import { getDB } from "../lib/db.js";
import { requireAuth } from "../middleware/auth.js";

const router = express.Router();

// GET /api/notifications  (my notifications, login required)
router.get("/", requireAuth, async (req, res) => {
  const notifications = await getDB().collection("notifications")
    .find({ userId: req.user.id }).sort({ createdAt: -1 }).limit(50).toArray();
  const unread = notifications.filter((n) => !n.isRead).length;
  res.json({ notifications, unread });
});

// PATCH /api/notifications/:id/read
router.patch("/:id/read", requireAuth, async (req, res) => {
  if (!ObjectId.isValid(req.params.id)) return res.status(400).json({ message: "Invalid notification id." });
  const r = await getDB().collection("notifications").updateOne(
    { _id: new ObjectId(req.params.id), userId: req.user.id },
    { $set: { isRead: true } }
  );
  if (!r.matchedCount) return res.status(404).json({ message: "Notification not found." });
  res.json({ message: "Marked as read." });
});

export default router;
