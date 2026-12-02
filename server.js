require("dotenv").config();
const path = require("path");
const http = require("http");
const express = require("express");
const helmet = require("helmet");
const cors = require("cors");
const rateLimit = require("express-rate-limit");
const mongoose = require("mongoose");
const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");
const { Server } = require("socket.io");

const app = express();
const server = http.createServer(app);
const io = new Server(server);
const PORT = Number(process.env.PORT || 3000);
const JWT_SECRET = process.env.JWT_SECRET || "local-demo-secret-change-me";
const STARTING_CREDITS = Number(process.env.STARTING_CREDITS || 1000);

app.use(helmet({ contentSecurityPolicy: false }));
app.use(cors());
app.use(express.json({ limit: "20kb" }));
app.use(express.static(path.join(__dirname, "public")));
app.use("/api/", rateLimit({ windowMs: 60_000, limit: 120 }));

const userSchema = new mongoose.Schema({
  username: { type: String, unique: true, required: true, minlength: 3, maxlength: 20 },
  passwordHash: { type: String, required: true },
  credits: { type: Number, default: STARTING_CREDITS, min: 0 }
}, { timestamps: true });
const User = mongoose.model("User", userSchema);

const roundSchema = new mongoose.Schema({
  crashPoint: Number,
  createdAt: { type: Date, default: Date.now }
});
const Round = mongoose.model("Round", roundSchema);

function signToken(user) {
  return jwt.sign({ id: user._id.toString(), username: user.username }, JWT_SECRET, { expiresIn: "7d" });
}
function auth(req, res, next) {
  const header = req.headers.authorization || "";
  const token = header.startsWith("Bearer ") ? header.slice(7) : "";
  try {
    if (!token) throw new Error("Missing token");
    req.user = jwt.verify(token, JWT_SECRET);
    next();
  } catch {
    res.status(401).json({ error: "Please log in again." });
  }
}
function publicUser(user) {
  return { username: user.username, credits: user.credits };
}

app.post("/api/register", async (req, res) => {
  try {
    const username = String(req.body.username || "").trim();
    const password = String(req.body.password || "");
    if (!/^[a-zA-Z0-9_]{3,20}$/.test(username))
      return res.status(400).json({ error: "Username must be 3–20 letters, numbers or underscores." });
    if (password.length < 8)
      return res.status(400).json({ error: "Password must be at least 8 characters." });
    if (await User.findOne({ username }))
      return res.status(409).json({ error: "That username is already taken." });
    const passwordHash = await bcrypt.hash(password, 12);
    const user = await User.create({ username, passwordHash, credits: STARTING_CREDITS });
    res.json({ token: signToken(user), user: publicUser(user) });
  } catch (err) {
    res.status(500).json({ error: "Could not create account." });
  }
});

app.post("/api/login", async (req, res) => {
  const username = String(req.body.username || "").trim();
  const password = String(req.body.password || "");
  const user = await User.findOne({ username });
  if (!user || !(await bcrypt.compare(password, user.passwordHash)))
    return res.status(401).json({ error: "Incorrect username or password." });
  res.json({ token: signToken(user), user: publicUser(user) });
});

app.get("/api/me", auth, async (req, res) => {
  const user = await User.findById(req.user.id);
  if (!user) return res.status(404).json({ error: "Account not found." });
  res.json({ user: publicUser(user) });
});

// Server-authoritative game state. All credits are fictional demo credits.
let phase = "waiting";
let roundId = 0;
let roundStartedAt = 0;
let crashPoint = 1.5;
let multiplier = 1;
let nextRoundAt = Date.now() + 5000;
const bets = new Map(); // userId -> { username, amount, cashedOut, payout }
const history = [];

function makeCrashPoint() {
  // Demonstration-only random crash point. Not a production gambling algorithm.
  const raw = 0.99 / Math.random();
  return Math.max(1, Math.min(30, Math.floor(raw * 100) / 100));
}
function snapshot() {
  return {
    phase, roundId, multiplier: Number(multiplier.toFixed(2)),
    nextRoundAt, history: history.slice(0, 12),
    players: [...bets.values()].map(b => ({
      username: b.username, amount: b.amount,
      cashedOut: b.cashedOut, payout: b.payout
    }))
  };
}
function broadcast() { io.emit("gameState", snapshot()); }

async function settleLosses() {
  for (const [userId, bet] of bets.entries()) {
    if (!bet.cashedOut) {
      // Stake was deducted when bet was accepted. No further debit on crash.
      bet.lost = true;
    }
  }
}
async function startRound() {
  roundId += 1;
  phase = "flying";
  roundStartedAt = Date.now();
  crashPoint = makeCrashPoint();
  multiplier = 1;
  bets.clear();
  broadcast();
}
async function crashRound() {
  phase = "crashed";
  multiplier = crashPoint;
  await settleLosses();
  history.unshift({ id: roundId, multiplier: Number(crashPoint.toFixed(2)) });
  history.splice(12);
  try { await Round.create({ crashPoint }); } catch {}
  broadcast();
  nextRoundAt = Date.now() + 6500;
  setTimeout(() => {
    phase = "waiting";
    multiplier = 1;
    broadcast();
    setTimeout(startRound, 5000);
  }, 1500);
}

setInterval(() => {
  if (phase === "waiting") {
    if (Date.now() >= nextRoundAt) startRound();
    else broadcast();
  } else if (phase === "flying") {
    const elapsed = (Date.now() - roundStartedAt) / 1000;
    multiplier = Math.exp(elapsed * 0.12);
    if (multiplier >= crashPoint) crashRound();
    else broadcast();
  }
}, 100);

app.post("/api/bet", auth, async (req, res) => {
  if (phase !== "waiting") return res.status(400).json({ error: "Bets are closed for this round." });
  const amount = Number(req.body.amount);
  if (!Number.isInteger(amount) || amount < 1 || amount > 5000)
    return res.status(400).json({ error: "Choose 1–5,000 demo credits." });
  const key = req.user.id;
  if (bets.has(key)) return res.status(400).json({ error: "You already placed a bet this round." });
  const user = await User.findById(key);
  if (!user || user.credits < amount) return res.status(400).json({ error: "Not enough demo credits." });
  user.credits -= amount;
  await user.save();
  bets.set(key, { username: user.username, amount, cashedOut: false, payout: 0 });
  broadcast();
  res.json({ user: publicUser(user), message: "Demo bet placed." });
});

app.post("/api/cashout", auth, async (req, res) => {
  if (phase !== "flying") return res.status(400).json({ error: "The round is not flying." });
  const bet = bets.get(req.user.id);
  if (!bet || bet.cashedOut) return res.status(400).json({ error: "No active bet to cash out." });
  const user = await User.findById(req.user.id);
  if (!user) return res.status(404).json({ error: "Account not found." });
  const paidAt = Number(multiplier.toFixed(2));
  const payout = Math.floor(bet.amount * paidAt);
  bet.cashedOut = true;
  bet.payout = payout;
  bet.cashoutAt = paidAt;
  user.credits += payout;
  await user.save();
  broadcast();
  res.json({ user: publicUser(user), payout, multiplier: paidAt });
});

io.on("connection", socket => {
  socket.emit("gameState", snapshot());
});

async function boot() {
  try {
    await mongoose.connect(process.env.MONGODB_URI || "mongodb://127.0.0.1:27017/aviator_x_demo");
    console.log("MongoDB connected.");
  } catch (err) {
    console.error("MongoDB connection failed:", err.message);
    console.error("Start MongoDB or check MONGODB_URI, then restart this server.");
    process.exit(1);
  }
  nextRoundAt = Date.now() + 5000;
  server.listen(PORT, () => console.log(`AVIATOR X is running at http://localhost:${PORT}`));
}
boot();
