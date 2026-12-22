import { MongoClient } from "mongodb";

let client;
let db;

// One shared MongoClient for the API routes and the Better Auth adapter.
export function getMongoClient() {
  if (!process.env.MONGO_URI) return null;
  if (!client) client = new MongoClient(process.env.MONGO_URI);
  return client;
}

export async function connectDB() {
  if (db) return db;
  const mongo = getMongoClient();
  if (!mongo) throw new Error("MONGO_URI is missing. Sahadat sets it himself in .env / Vercel.");
  await mongo.connect();
  db = mongo.db("solveatlas");
  await db.collection("votes").createIndex({ userId: 1, targetId: 1 }, { unique: true });
  await db.collection("problems").createIndex({ title: "text", description: "text" });
  return db;
}

export function getDB() {
  if (!db) throw new Error("Database not connected");
  return db;
}
