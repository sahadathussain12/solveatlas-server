// Better Auth server config with the MongoDB adapter.
// Sahadat sets the values himself in .env / Vercel — never in chat, never pushed:
// MONGO_URI, BETTER_AUTH_SECRET, BETTER_AUTH_URL,
// GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET, CLIENT_URL,
// RESEND_API_KEY + EMAIL_FROM (optional, password-reset email).
import { betterAuth } from "better-auth";
import { mongodbAdapter } from "better-auth/adapters/mongodb";
import { getMongoClient } from "./db.js";

let auth;

// Same origin list CORS uses: CLIENT_URL may hold several comma-separated
// origins; localhost and the live client are always trusted.
export function trustedOriginList() {
  return [...new Set([
    ...(process.env.CLIENT_URL || "").split(",").map((o) => o.trim()).filter(Boolean),
    "http://localhost:3000",
    "https://solveatlas-client.vercel.app",
  ])];
}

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

  // Password reset email only when Resend is configured. Without it,
  // sendResetPassword stays undefined and Better Auth answers honestly
  // instead of pretending an email was sent.
  const emailConfigured = Boolean(process.env.RESEND_API_KEY && process.env.EMAIL_FROM);
  const sendResetPassword = emailConfigured
    ? async ({ user, url }) => {
        const r = await fetch("https://api.resend.com/emails", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${process.env.RESEND_API_KEY}`,
          },
          body: JSON.stringify({
            from: process.env.EMAIL_FROM,
            to: [user.email],
            subject: "Reset your SolveAtlas password",
            text: `Hello ${user.name || ""},\n\nReset your SolveAtlas password with this link:\n${url}\n\nIf you did not ask for this, ignore this email.`,
          }),
        });
        if (!r.ok) throw new Error("Could not send reset email.");
      }
    : undefined;

  auth = betterAuth({
    database: mongodbAdapter(client.db("solveatlas"), { client }),
    secret: process.env.BETTER_AUTH_SECRET,
    baseURL: process.env.BETTER_AUTH_URL || "http://localhost:5000",
    trustedOrigins: trustedOriginList(),
    emailAndPassword: { enabled: true, ...(sendResetPassword ? { sendResetPassword } : {}) },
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
        // Profile fields are edited through PATCH /api/users/me only.
        bio: { type: "string", defaultValue: "", input: false },
        country: { type: "string", defaultValue: "", input: false },
        // No default for username: "" would collide with the sparse
        // unique index when the second user registers.
        username: { type: "string", input: false },
        website: { type: "string", defaultValue: "", input: false },
        isExpert: { type: "boolean", defaultValue: false, input: false },
        disabled: { type: "boolean", defaultValue: false, input: false },
      },
    },
  });
  return auth;
}
