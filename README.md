# AVIATOR X — Virtual-credit demo

A beginner-friendly, full-stack crash-game-style demonstration. It uses **fictional virtual credits only**. It has no deposits, withdrawals, payment processing, prizes, or real-money wagering.

## Requirements

- Windows 10/11
- Node.js LTS
- MongoDB Community Server running locally
- Visual Studio Code (recommended)

## Run on Windows

1. Install Node.js LTS from https://nodejs.org/en/download
2. Install MongoDB Community Server from https://www.mongodb.com/try/download/community
3. Open this `AVIATOR-X` folder in VS Code.
4. In VS Code choose **Terminal → New Terminal**.
5. Run:

   ```bash
   npm install
   ```

6. Copy `.env.example` and rename the copy to `.env`.
7. Open `.env`. For local use, the default MongoDB URI should work if MongoDB is running. Change `JWT_SECRET` to a long random string.
8. Run:

   ```bash
   npm start
   ```

9. Open http://localhost:3000 in Chrome.

## How to test

- Create an account (username 3–20 letters/numbers/underscores, password at least 8 characters).
- Each new account receives 1,000 virtual credits.
- Place a demo bet while the game is waiting.
- During flight, click Cash Out before the round ends.
- Open a second browser/incognito window to test another account.

## Project structure

- `server.js` — Express API, authentication, MongoDB models, server-authoritative demo rounds and Socket.IO updates.
- `public/index.html` — page structure.
- `public/style.css` — responsive dark red/black interface.
- `public/app.js` — browser interaction and live updates.
- `.env.example` — local environment settings.

## Important before any public deployment

This starter is intentionally limited to a virtual-credit demo. Do not add real-money deposits, withdrawals, wagering, cash prizes, or payment gateways without qualified legal review and all required approvals. Replace the demo random round generator with a professionally audited, independently verifiable system before using it for any high-stakes purpose. Add production-grade monitoring, backups, CSRF protections, account recovery, email verification, audit logs, automated tests and security review before public launch.

The default JWT secret is for local development only. Never deploy with the fallback secret or commit `.env` to source control.
