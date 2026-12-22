import { MongoClient } from "mongodb";

let client;
let db;
let connecting;

// One shared MongoClient for the API routes and the Better Auth adapter.
export function getMongoClient() {
  if (!process.env.MONGO_URI) return null;
  if (!client) client = new MongoClient(process.env.MONGO_URI);
  return client;
}

export async function connectDB() {
  if (db) return db;
  // Cache the in-flight connection: on Vercel many requests can arrive
  // at once on a cold start, and they must share one connection.
  if (!connecting) {
    connecting = (async () => {
      const mongo = getMongoClient();
      if (!mongo) throw new Error("MONGO_URI is missing. Sahadat sets it himself in .env / Vercel.");
      await mongo.connect();
      const database = mongo.db("solveatlas");
      await database.collection("votes").createIndex({ userId: 1, targetId: 1 }, { unique: true });
      await database.collection("problems").createIndex({ title: "text", description: "text" });
      db = database;
      return db;
    })().catch((e) => { connecting = undefined; throw e; });
  }
  return connecting;
}

export function getDB() {
  if (!db) throw new Error("Database not connected");
  return db;
}
