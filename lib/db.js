import { MongoClient } from "mongodb";
let db;
export async function connectDB(){
  if(db) return db;
  if(!process.env.MONGO_URI) throw new Error("MONGO_URI is missing. Sahadat sets it himself in .env / Vercel.");
  const client = new MongoClient(process.env.MONGO_URI);
  await client.connect();
  db = client.db("solveatlas");
  await db.collection("votes").createIndex({userId:1,targetId:1},{unique:true});
  await db.collection("problems").createIndex({title:"text",description:"text"});
  return db;
}
export function getDB(){ if(!db) throw new Error("Database not connected"); return db; }
