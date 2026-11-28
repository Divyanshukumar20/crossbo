# CrossBo

A private, real-time multiplayer Tic-Tac-Toe game with live chat. Built with React, Node.js, Express, Socket.IO, and PostgreSQL.

## Run locally

Requirements: Node.js 20.19+ and PostgreSQL 16+ (or Docker).

1. Start PostgreSQL with `docker compose up -d postgres`, or connect to an existing PostgreSQL instance.
2. Copy `.env.example` to `.env` and update `DATABASE_URL` if needed. Environment variables can also be set in your shell. The defaults work with the Docker Compose database.
3. Run `npm install` and `npm run dev`.
4. Open `http://localhost:5173`. Use a second browser profile or device to join with the invitation link or six-character code.

For a production build, run `npm run build` then `npm start`. Serve the app over HTTPS so the browser can copy invitation links. Set `DATABASE_URL`, `PORT`, and `CLIENT_ORIGIN` for your deployment.

## Deploy on Render

The root `render.yaml` provisions a Node web service and PostgreSQL database in the Singapore region. Push this repository to GitHub, then create a new Render Blueprint from the repository. Render runs the build and starts the server; `DATABASE_URL` is wired from the database automatically. The server creates its tables on startup.

The Blueprint currently uses Render's free plans. Free web services spin down after 15 minutes of inactivity, and free PostgreSQL databases expire after 30 days. Upgrade the database plan before expiration if you need a durable resume link.

## What it supports

- Private two-player rooms with shareable invitation links and codes
- Server-validated turns, moves, wins, draws, and new rounds
- Live room presence, disconnect indicators, and reconnection using a browser-stored player token
- Persisted rooms and chat messages in PostgreSQL

Run `npm test` for the game rule tests.
