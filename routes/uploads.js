import express from "express";
import crypto from "crypto";
import { requireAuth } from "../middleware/auth.js";

const router = express.Router();

// POST /api/uploads/sign (login required)
// Returns a Cloudinary signed-upload signature so the browser uploads
// directly to Cloudinary — files never touch this server. The API
// secret stays server-side; only the signature is returned.
// Sahadat sets CLOUDINARY_CLOUD_NAME / CLOUDINARY_API_KEY /
// CLOUDINARY_API_SECRET himself in .env / Vercel.
router.post("/sign", requireAuth, (req, res) => {
  const cloudName = process.env.CLOUDINARY_CLOUD_NAME;
  const apiKey = process.env.CLOUDINARY_API_KEY;
  const apiSecret = process.env.CLOUDINARY_API_SECRET;
  if (!cloudName || !apiKey || !apiSecret) {
    return res.status(503).json({
      configured: false,
      message: "Image upload storage is not configured yet. Add an image URL instead.",
    });
  }
  const timestamp = Math.floor(Date.now() / 1000);
  const folder = "solveatlas";
  // Cloudinary signature: sha1 of alphabetically sorted params + secret.
  const signature = crypto
    .createHash("sha1")
    .update(`folder=${folder}&timestamp=${timestamp}${apiSecret}`)
    .digest("hex");
  res.json({ configured: true, cloudName, apiKey, timestamp, signature, folder });
});

export default router;
