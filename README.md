# SolveAtlas Server

Real Problems. Verified Solutions. Better World.

Backend API for SolveAtlas: problems, solutions with owner-confirmed
outcomes, comments/replies, helpful votes, saved solutions, reports,
notifications, categories, contact messages and an admin API.
All counts (solutions, votes, comments, category totals, admin stats)
are computed from real database documents — no fake numbers.

## Tech
- Node.js + Express.js (ES modules)
- MongoDB (native driver, database `solveatlas`)
- Better Auth (email/password + Google), role in DB, admin via script

## Run locally
```bash
git clone https://github.com/sahadathussain12/solveatlas-server.git
cd solveatlas-server
npm install
cp .env.example .env   # set your own values yourself
npm run dev
npm test               # validation + rate-limit unit tests (no DB needed)
```
Server runs on http://localhost:5000

## Environment variables
Copy `.env.example` to `.env` and set your own values yourself.
Never commit `.env` and never share secrets in chat. Names only:

- `PORT`
- `MONGO_URI`
- `BETTER_AUTH_SECRET`
- `BETTER_AUTH_URL`
- `GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET` (optional, Google login)
- `CLIENT_URL` (one origin, or several comma-separated)
- `ADMIN_EMAIL` (only for `npm run make-admin`)
- `AI_API_KEY` / `AI_MODEL` / `AI_API_URL` (optional, real AI chatbot)
- `CLOUDINARY_CLOUD_NAME` / `CLOUDINARY_API_KEY` / `CLOUDINARY_API_SECRET`
  (optional, signed image uploads; without them the upload endpoint
  answers 503 and users add an image URL instead)
- `RESEND_API_KEY` / `EMAIL_FROM` (optional, password-reset email;
  without them reset email is not sent)

## Admin account
There is no separate admin password. Register normally on the website,
set `ADMIN_EMAIL` to that email in `.env`, then run:

```bash
npm run make-admin
```

Log out and log in again — that account is now admin.

## API endpoints
Auth is Better Auth at `/api/auth/*`. Private routes need the session
cookie; disabled accounts get 403. Writes and AI chat are rate limited;
JSON bodies are capped at 100kb.

- `GET /api/categories` → categories with real `problemCount`
  (DB categories if created, else 8 defaults)
- `GET /api/problems?search&category&country&sort=latest|trending|unanswered|helpful&page&limit`
  → `{ problems, total, page, totalPages }` with `solutionCount`,
  `helpfulVotes`, `commentCount`, `authorName`, lowercase `status`
- `POST /api/problems` (auth), `GET/PATCH/DELETE /api/problems/:id`
  (edit/delete owner only, delete cascades)
- `GET /api/solutions?problemId&sort=helpful|latest&featured=1&page&limit`
  → with `helpfulVotes`, `authorName`, `problemTitle`
- `POST /api/solutions` (auth), `PATCH/DELETE /api/solutions/:id` (own)
- `PATCH /api/solutions/:id/outcome` (problem owner only)
  `{ outcome: "worked" | "partially" | "did_not_work" }`
- `GET /api/comments?problemId=|solutionId=`, `POST /api/comments`,
  `PATCH/DELETE /api/comments/:id` (own; delete removes replies)
- `POST /api/votes`, `DELETE /api/votes/:targetId`, `GET /api/votes/me`
  (no self-vote, duplicates 409)
- `GET/POST /api/saved-solutions`, `DELETE /api/saved-solutions/:solutionId`
- `GET /api/notifications`, `PATCH /api/notifications/:id/read`,
  `PATCH /api/notifications/read-all`
  (created on solution, comment/reply, vote and outcome)
- `GET/PATCH /api/users/me`, `GET /api/users/me/problems`,
  `GET /api/users/me/solutions`, `GET /api/users/experts`,
  `GET /api/users/:username` (public, no email)
- `POST /api/reports` (duplicate pending report 409)
- `POST /api/contact` (stored for admin, rate limited)
- `POST /api/uploads/sign` (auth; Cloudinary signature or honest 503)
- `POST /api/ai/chat` `{ message, history? }` →
  `{ reply, suggestions, source, label, similarProblems, followUpQuestion }`
- Admin (auth + admin role): `GET /api/admin/stats`, `GET /api/admin/users?search`,
  `PATCH /api/admin/users/:id` `{ role?, isExpert?, disabled? }`,
  `GET/DELETE /api/admin/problems[/:id]`, `GET/DELETE /api/admin/solutions[/:id]`,
  `GET/PATCH /api/admin/reports[/:id]`,
  `GET/POST/PATCH/DELETE /api/admin/categories[/:id]`,
  `GET /api/admin/contact-messages`, `GET /api/admin/settings`
  (configured/not booleans only, never secret values)

## AI chatbot
`POST /api/ai/chat` with `{ "message": "...", "history": [...] }`
(history capped at 10). If `AI_API_KEY` is set in `.env`, a real AI
answers (labelled, never verified). Without a key, ready-made
Bangla/Roman/English answers are used and labelled as such.
`similarProblems` comes from real problems in the database.

## Known blockers (need Sahadat's own accounts/keys)
- Real AI: needs `AI_API_KEY` set by Sahadat (cost decision).
- Image upload storage: needs Cloudinary env vars set by Sahadat;
  until then image URLs work and upload signing returns 503.
- Password-reset email: needs `RESEND_API_KEY` + `EMAIL_FROM`.
- Google login: needs Google env vars + redirect URI (below).
- Live core-loop test (login → post → solution → outcome) needs a
  real logged-in account on the deployed site.

## Client
Frontend repo: https://github.com/sahadathussain12/solveatlas-client

Built by Sahadat Hussain — https://protfulliyo.vercel.app

## Deploy on Vercel (server first)
1. Vercel > Add New > Project > import `solveatlas-server`. Framework: Other. Root directory: `./`. Deploy.
2. Project > Settings > Environment Variables — set these yourself (never in chat):
   `MONGO_URI`, `BETTER_AUTH_SECRET`, `BETTER_AUTH_URL` (= this server's Vercel URL, no trailing slash),
   `CLIENT_URL` (= the client Vercel URL; add it after the client is deployed, then redeploy),
   `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` (optional, for Google login),
   `AI_API_KEY` (optional, real AI chatbot),
   `CLOUDINARY_*` (optional, image uploads),
   `RESEND_API_KEY`, `EMAIL_FROM` (optional, password-reset email).
3. MongoDB Atlas > Network Access: allow access from anywhere (`0.0.0.0/0`) — Vercel has no fixed IP.
4. Google Cloud > OAuth client: add redirect URI `<server URL>/api/auth/callback/google`
   and JavaScript origin `<client URL>`.
5. Redeploy after changing any environment variable. Check `<server URL>/` shows "SolveAtlas API is running."
