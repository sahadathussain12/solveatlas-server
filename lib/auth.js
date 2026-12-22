// Better Auth server config with the MongoDB adapter.
// Sahadat sets the values himself in .env / Vercel — never in chat, never pushed:
// MONGO_URI, BETTER_AUTH_SECRET, BETTER_AUTH_URL,
// GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET, CLIENT_URL.
import { betterAuth } from "better-auth";
import { mongodbAdapter } from "better-auth/adapters/mongodb";
import { getMongoClient } from "./db.js";

let auth;

export function getAuth() {
  if (auth) return auth;
  const client = getMongoClient();
  // Without the database + secret, auth stays off and the API still runs.
  // The auth routes then answer 503 with a clear message.
  if (!client || !process.env.BETTER_AUTH_SECRET) return null;

  const google =
    process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET
      ? {
          google: {
            clientId: process.env.GOOGLE_CLIENT_ID,
            clientSecret: process.env.GOOGLE_CLIENT_SECRET,
          },
        }
      : {};

  auth = betterAuth({
    database: mongodbAdapter(client.db("solveatlas"), { client }),
    secret: process.env.BETTER_AUTH_SECRET,
    baseURL: process.env.BETTER_AUTH_URL || "http://localhost:5000",
    trustedOrigins: [process.env.CLIENT_URL || "http://localhost:3000"],
    emailAndPassword: { enabled: true },
    // Client and server live on different Vercel domains, so in
    // production the session cookie must be allowed cross-site.
    ...((process.env.BETTER_AUTH_URL || "").startsWith("https://")
      ? { advanced: { defaultCookieAttributes: { sameSite: "none", secure: true, partitioned: true } } }
      : {}),
    socialProviders: google,
    user: {
      additionalFields: {
        // Users can never give themselves a role; admin is set in the database.
        role: { type: "string", defaultValue: "user", input: false },
      },
    },
  });
  return auth;
}
