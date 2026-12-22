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

## Client
Frontend repo: https://github.com/sahadathussain12/solveatlas-client

Built by Sahadat Hussain — https://protfulliyo.vercel.app
