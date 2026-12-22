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

// Indexes are created safely: if old duplicate data blocks a unique
// index, the server still starts (that index is skipped, not fatal).
async function ensureIndexes(database) {
  const specs = [
    ["votes", { userId: 1, targetId: 1 }, { unique: true }],
    ["votes", { targetId: 1, targetType: 1 }, {}],
    ["problems", { title: "text", description: "text" }, {}],
    ["problems", { category: 1, createdAt: -1 }, {}],
    ["problems", { country: 1, createdAt: -1 }, {}],
    ["problems", { createdAt: -1 }, {}],
    ["problems", { userId: 1, createdAt: -1 }, {}],
    ["solutions", { problemId: 1, createdAt: -1 }, {}],
    ["solutions", { userId: 1, createdAt: -1 }, {}],
    ["comments", { problemId: 1, createdAt: 1 }, {}],
    ["comments", { solutionId: 1, createdAt: 1 }, {}],
    ["comments", { parentId: 1 }, {}],
    ["notifications", { userId: 1, createdAt: -1 }, {}],
    ["notifications", { userId: 1, isRead: 1 }, {}],
    ["savedSolutions", { userId: 1, solutionId: 1 }, { unique: true }],
    ["reports", { status: 1, createdAt: -1 }, {}],
    ["reports", { reporterId: 1, targetId: 1, status: 1 }, {}],
    ["categories", { name: 1 }, { unique: true }],
    ["user", { username: 1 }, { unique: true, sparse: true }],
    ["contactMessages", { createdAt: -1 }, {}],
  ];
  await Promise.all(
    specs.map(([collection, keys, options]) =>
      database.collection(collection).createIndex(keys, options).catch(() => null)
    )
  );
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
      await ensureIndexes(database);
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

// For optional DB use (AI similar-problems): returns null instead of throwing.
export function tryGetDB() {
  return db || null;
}
