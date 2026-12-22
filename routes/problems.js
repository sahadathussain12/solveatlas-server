import express from "express";
import { ObjectId } from "mongodb";
import { getDB } from "../lib/db.js";
import { requireAuth } from "../middleware/auth.js";
const router = express.Router();
const CATEGORIES=["Technology","Software","Internet","Education","Home","Business","Daily Life","Travel"];
router.get("/", async (req,res)=>{
  try{
    const q={};
    if(req.query.category) q.category=req.query.category;
    if(req.query.country) q.country=req.query.country;
    if(req.query.search) q.$text={$search:req.query.search};
    const problems=await getDB().collection("problems").find(q).sort({createdAt:-1}).limit(50).toArray();
    res.json({problems});
  }catch(e){res.status(500).json({message:"Could not load problems."})}
});
router.get("/:id", async (req,res)=>{
  if(!ObjectId.isValid(req.params.id)) return res.status(400).json({message:"Invalid problem id."});
  const problem=await getDB().collection("problems").findOne({_id:new ObjectId(req.params.id)});
  if(!problem) return res.status(404).json({message:"Problem not found."});
  res.json({problem});
});
router.post("/", requireAuth, async (req,res)=>{
  const {title,description,category,country,tags,attemptedSolutions}=req.body||{};
  if(!title||title.trim().length<10) return res.status(400).json({message:"Title must be at least 10 characters."});
  if(!description||description.trim().length<20) return res.status(400).json({message:"Description must be at least 20 characters."});
  if(!CATEGORIES.includes(category)) return res.status(400).json({message:"Choose a valid category."});
  const doc={title:title.trim(),description:description.trim(),category,country:country||"",tags:Array.isArray(tags)?tags:[],attemptedSolutions:attemptedSolutions||"",userId:req.user.id,status:"open",createdAt:new Date(),updatedAt:new Date()};
  const r=await getDB().collection("problems").insertOne(doc);
  res.status(201).json({message:"Problem posted.",id:r.insertedId});
});
export default router;
