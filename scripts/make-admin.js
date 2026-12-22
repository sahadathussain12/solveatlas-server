// Make one registered user an admin.
//
// How to use (Sahadat does this himself, no secret in chat / GitHub):
//   1. Register normally on the website first (email/password or Google).
//   2. In the server .env set:  ADMIN_EMAIL=your-own-email
//      (MONGO_URI must already be set in the same .env)
//   3. Run:  npm run make-admin
//
// There is no separate admin password. The same account logs in normally,
// and the role in the database makes it admin. Users can never give
// themselves a role from the website (role field has input: false).
import dotenv from "dotenv";
import { MongoClient } from "mongodb";

dotenv.config();

const email = (process.env.ADMIN_EMAIL || process.argv[2] || "").trim().toLowerCase();

if (!process.env.MONGO_URI) {
  console.error("MONGO_URI is missing. Set it in the server .env first.");
  process.exit(1);
}
if (!email) {
  console.error("ADMIN_EMAIL is missing. Set ADMIN_EMAIL=your-own-email in the server .env, then run: npm run make-admin");
  process.exit(1);
}

const client = new MongoClient(process.env.MONGO_URI);

try {
  await client.connect();
  const db = client.db("solveatlas");
  // Better Auth stores accounts in the "user" collection.
  const users = db.collection("user");

  const user = await users.findOne({ email });
  if (!user) {
    console.error(`No account found for ${email}. Register on the website first, then run this again.`);
    process.exit(1);
  }
  if (user.role === "admin") {
    console.log(`${email} is already admin. Nothing to do.`);
  } else {
    await users.updateOne({ _id: user._id }, { $set: { role: "admin", updatedAt: new Date() } });
    console.log(`Done. ${email} is now admin. Log out and log in again to see the admin pages.`);
  }
} catch (error) {
  console.error("Could not make admin:", error.message);
  process.exit(1);
} finally {
  await client.close().catch(() => {});
}
