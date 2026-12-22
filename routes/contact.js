import express from "express";
import { getDB } from "../lib/db.js";
import { cleanStr, validateEmail } from "../lib/validate.js";
import { createRateLimit } from "../lib/rate-limit.js";

const router = express.Router();
// Stricter limit than general writes: contact form spam guard.
const contactLimit = createRateLimit({
  windowMs: 60 * 60 * 1000,
  max: 5,
  message: "Too many messages. Please wait before sending another.",
});

// POST /api/contact { name, email, subject, message }
// Stored in contactMessages for the admin panel; no email is promised.
router.post("/", contactLimit, async (req, res) => {
  const body = req.body || {};
  const name = cleanStr(body.name, { field: "Name", min: 2, max: 80, required: true });
  if (name.error) return res.status(400).json({ message: name.error });
  const email = validateEmail(body.email);
  if (email.error) return res.status(400).json({ message: email.error });
  const subject = cleanStr(body.subject, { field: "Subject", min: 3, max: 120, required: true });
  if (subject.error) return res.status(400).json({ message: subject.error });
  const message = cleanStr(body.message, { field: "Message", min: 10, max: 2000, required: true });
  if (message.error) return res.status(400).json({ message: message.error });
  try {
    const doc = {
      name: name.value,
      email: email.value,
      subject: subject.value,
      message: message.value,
      status: "new",
      createdAt: new Date(),
    };
    const r = await getDB().collection("contactMessages").insertOne(doc);
    res.status(201).json({ message: "Message received. Thank you!", id: r.insertedId });
  } catch {
    res.status(500).json({ message: "Could not send your message. Please try again." });
  }
});

export default router;
