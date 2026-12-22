import express from "express";
import { ObjectId } from "mongodb";
import { getDB } from "../lib/db.js";
import { requireAuth } from "../middleware/auth.js";
const router=express.Router();
router.get("/", async(req,res)=>{
  const q={};
  if(req.query.problemId&&ObjectId.isValid(req.query.problemId)) q.problemId=new ObjectId(req.query.problemId);
  const solutions=await getDB().collection("solutions").find(q).sort({createdAt:-1}).limit(50).toArray();
  res.json({solutions});
});
router.post("/", requireAuth, async(req,res)=>{
  const {problemId,description,steps,estimatedTime,estimatedCost,risks}=req.body||{};
  if(!ObjectId.isValid(problemId||"")) return res.status(400).json({message:"Valid problemId is required."});
  if(!description||description.trim().length<10) return res.status(400).json({message:"Solution must be at least 10 characters."});
  const doc={problemId:new ObjectId(problemId),userId:req.user.id,description:description.trim(),steps:steps||"",estimatedTime:estimatedTime||"",estimatedCost:estimatedCost||"",risks:risks||"",verificationStatus:"proposed",createdAt:new Date(),updatedAt:new Date()};
  const r=await getDB().collection("solutions").insertOne(doc);
  res.status(201).json({message:"Solution posted.",id:r.insertedId});
});
export default router;
