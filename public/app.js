const $ = id => document.getElementById(id);
let token = localStorage.getItem("aviatorx_token") || "";
let currentUser = null;
let authMode = "login";
let myBet = false;
let socket;

function money(n) { return Number(n || 0).toLocaleString("en-IN"); }
function setMessage(id, text, error=false) {
  $(id).textContent = text;
  $(id).style.color = error ? "#ff777d" : "#a8a8b2";
}
async function api(url, options={}) {
  const response = await fetch(url, {
    ...options,
    headers: { "Content-Type":"application/json", ...(token ? {Authorization:`Bearer ${token}`} : {}), ...(options.headers||{}) }
  });
  const data = await response.json().catch(()=>({error:"Unexpected server response"}));
  if (!response.ok) throw new Error(data.error || "Request failed.");
  return data;
}
function updateUser(user) {
  currentUser = user;
  $("balance").textContent = `${money(user.credits)} credits`;
  $("profileBalance").textContent = money(user.credits);
  $("playerName").textContent = user.username;
  $("authPanel").classList.add("hidden");
  $("profilePanel").classList.remove("hidden");
  $("logoutBtn").classList.remove("hidden");
}
function showLoggedOut() {
  currentUser = null; token = ""; myBet = false;
  localStorage.removeItem("aviatorx_token");
  $("balance").textContent = "Sign in to play";
  $("authPanel").classList.remove("hidden");
  $("profilePanel").classList.add("hidden");
  $("logoutBtn").classList.add("hidden");
  $("cashoutBtn").disabled = true;
}
async function loadMe() {
  if (!token) return showLoggedOut();
  try { const data = await api("/api/me"); updateUser(data.user); }
  catch { showLoggedOut(); }
}
document.querySelectorAll(".tab").forEach(btn => btn.addEventListener("click", () => {
  authMode = btn.dataset.tab;
  document.querySelectorAll(".tab").forEach(x => x.classList.toggle("active", x===btn));
  $("authSubmit").textContent = authMode === "login" ? "LOG IN" : "CREATE ACCOUNT";
  $("password").autocomplete = authMode === "login" ? "current-password" : "new-password";
  setMessage("authMessage", authMode === "register" ? "New accounts receive 1,000 virtual credits." : "");
}));
$("authForm").addEventListener("submit", async e => {
  e.preventDefault();
  $("authSubmit").disabled = true;
  try {
    const data = await api(`/api/${authMode}`, {method:"POST", body:JSON.stringify({
      username:$("username").value.trim(), password:$("password").value
    })});
    token = data.token; localStorage.setItem("aviatorx_token", token);
    updateUser(data.user); setMessage("betMessage", "You're signed in. Place a virtual-credit bet before the next round.");
  } catch(err) { setMessage("authMessage", err.message, true); }
  finally { $("authSubmit").disabled = false; }
});
$("logoutBtn").addEventListener("click", showLoggedOut);
document.querySelectorAll("[data-amount]").forEach(btn => btn.addEventListener("click", () => $("amount").value = btn.dataset.amount));

$("betBtn").addEventListener("click", async () => {
  if (!currentUser) return setMessage("betMessage", "Please sign in first.", true);
  $("betBtn").disabled = true;
  try {
    const data = await api("/api/bet", {method:"POST", body:JSON.stringify({amount:Number($("amount").value)})});
    updateUser(data.user); myBet = true;
    setMessage("betMessage", "Demo bet placed. Wait for the plane to fly.");
  } catch(err) { setMessage("betMessage", err.message, true); }
  finally { $("betBtn").disabled = false; }
});
$("cashoutBtn").addEventListener("click", async () => {
  $("cashoutBtn").disabled = true;
  try {
    const data = await api("/api/cashout", {method:"POST", body:"{}"});
    updateUser(data.user); myBet = false;
    setMessage("betMessage", `Cashed out at ${data.multiplier.toFixed(2)}x · +${money(data.payout)} demo credits`);
  } catch(err) { setMessage("betMessage", err.message, true); }
});

function render(state) {
  $("roundNo").textContent = `#${state.roundId || "—"}`;
  $("multiplier").innerHTML = `${Number(state.multiplier || 1).toFixed(2)}<span>x</span>`;
  $("status").textContent = state.phase === "waiting" ? "WAITING FOR NEXT FLIGHT" : state.phase === "flying" ? "THE PLANE IS FLYING — CASH OUT!" : "ROUND OVER";
  $("crashText").classList.toggle("hidden", state.phase !== "crashed");
  const m = Math.max(0, Number(state.multiplier || 1) - 1);
  $("plane").style.left = `${Math.min(78, 9 + m * 8)}%`;
  $("plane").style.bottom = `${Math.min(76, 13 + m * 6)}%`;
  $("betBtn").disabled = state.phase !== "waiting" || myBet || !currentUser;
  $("cashoutBtn").disabled = state.phase !== "flying" || !myBet;
  $("history").innerHTML = `<span class="muted">Recent rounds</span>` + (state.history || []).map(h =>
    `<span class="history-item ${h.multiplier >= 2 ? "hot" : ""}">${Number(h.multiplier).toFixed(2)}x</span>`).join("");
  $("players").innerHTML = (state.players || []).length ? state.players.map(p =>
    `<div class="player-row"><span>${escapeHtml(p.username)}</span><span>${money(p.amount)}</span><span>${p.cashedOut ? money(p.payout) : "—"}</span></div>`).join("")
    : `<p class="muted">No bets in this round yet.</p>`;
  if (state.phase === "crashed" && myBet) {
    myBet = false;
    setMessage("betMessage", "The plane flew away. Your demo stake was lost; try another round.");
    $("cashoutBtn").disabled = true;
  }
}
function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
}
function connectSocket() {
  socket = io();
  socket.on("gameState", render);
  socket.on("connect_error", () => setMessage("betMessage", "Connecting to game server…"));
}
loadMe();
connectSocket();
