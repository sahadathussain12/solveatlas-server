import express from "express";
import { requireAuth } from "../middleware/auth.js";
const router=express.Router();
router.get("/me", requireAuth, (req,res)=>res.json({user:req.user||null,message:"Profile comes from Better Auth session."}));
router.get("/:username", async(req,res)=>res.json({username:req.params.username,message:"Public profile lookup: step 9."}));
export default router;
