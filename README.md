# SolveAtlas Server

Real Problems. Verified Solutions. Better World.

Backend API for SolveAtlas: problems, solutions, comments, votes, saved solutions, reports and notifications.

## Tech
- Node.js + Express.js
- MongoDB
- Better Auth (email/password + Google)

## Run locally
```bash
git clone https://github.com/sahadathussain12/solveatlas-server.git
cd solveatlas-server
npm install
cp .env.example .env
npm run dev
```
Server runs on http://localhost:5000

## Environment variables
Copy `.env.example` to `.env` and set your own values yourself. Never commit `.env` and never share secrets in chat.

- `PORT`
- `MONGO_URI`
- `BETTER_AUTH_SECRET`
- `BETTER_AUTH_URL`
- `GOOGLE_CLIENT_ID`
- `GOOGLE_CLIENT_SECRET`
- `CLIENT_URL`
- `ADMIN_EMAIL` (only for `npm run make-admin`)
- `AI_API_KEY` (optional, real AI chatbot)
- `AI_MODEL` (optional)
- `AI_API_URL` (optional)

## Admin account
There is no separate admin password. Register normally on the website,
set `ADMIN_EMAIL` to that email in `.env`, then run:

```bash
npm run make-admin
```

Log out and log in again — that account is now admin.

## AI chatbot
`POST /api/ai/chat` with `{ "message": "..." }`. If `AI_API_KEY` is set
in `.env`, a real AI answers (labelled, never verified). Without a key,
ready-made Bangla/English answers are used and labelled as such.

## Client
Frontend repo: https://github.com/sahadathussain12/solveatlas-client

Built by Sahadat Hussain — https://protfulliyo.vercel.app

## Deploy on Vercel (server first)
1. Vercel > Add New > Project > import `solveatlas-server`. Framework: Other. Root directory: `./`. Deploy.
2. Project > Settings > Environment Variables — set these yourself (never in chat):
   `MONGO_URI`, `BETTER_AUTH_SECRET`, `BETTER_AUTH_URL` (= this server's Vercel URL, no trailing slash),
   `CLIENT_URL` (= the client Vercel URL; add it after the client is deployed, then redeploy),
   `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` (optional, for Google login),
   `AI_API_KEY` (optional, real AI chatbot).
3. MongoDB Atlas > Network Access: allow access from anywhere (`0.0.0.0/0`) — Vercel has no fixed IP.
4. Google Cloud > OAuth client: add redirect URI `<server URL>/api/auth/callback/google`
   and JavaScript origin `<client URL>`.
5. Redeploy after changing any environment variable. Check `<server URL>/` shows "SolveAtlas API is running."
