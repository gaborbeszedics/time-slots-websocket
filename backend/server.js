// Improved backend with:
// - server-side TTL cleanup for pending slots (5 min)
// - index-based updates to avoid overwriting whole state
// - basic concurrency guards
// - concise logging for Docker logs

const fs = require("fs");
const express = require("express");
const http = require("http");
const WebSocket = require("ws");
require("dotenv").config();

const FILE = "./data/slots.json";
const CONFIG_FILE = "./data/config.json";
const PENDING_TIMEOUT = 5 * 60 * 1000; // 5 perc

const app = express();
app.use(express.json());

const server = http.createServer(app);
const wss = new WebSocket.Server({ server });

// ---------- WebSocket ----------
wss.on("connection", (ws) => {
  log("WS connected");
  ws.isAdmin = false;

  const config = readConfig();
  ws.send(JSON.stringify({
    type: "state",
    slots: readSlots(),
    config: {
      title: config.title,
      date: config.date,
    },
  }));

  ws.on("message", (msg) => {
    try {
      const data = JSON.parse(msg);
      console.dir(data);

      if (data.type === "updateOne") {
        const { index, status, name } = data;
        const slots = readSlots();

        if (index < 0 || index >= slots.length) {
          log("WS invalid index", index);
          return;
        }

        const current = slots[index];

        if (status === "pending" && current.status === "free") {
          slots[index] = {
            ...current,
            status: "pending",
            timestamp: Date.now(),
          };

          log("WS PENDING", { index });
        }

        if (status === "taken" && current.status === "pending") {
          slots[index] = {
            ...current,
            status: "taken",
            name: name || "",
            timestamp: Date.now(),
          };

          log("WS BOOKED", { index, name });
        }

        if (status === "free") {
          slots[index] = {
            ...current,
            status: "free",
            name: "",
            timestamp: 0,
          };

          log("WS RELEASED", { index });
        }

        writeSlots(slots);
        broadcastState();
      }

      if (data.type === "adminUpdate") {
        if (!ws.isAdmin) {
          log("WS adminUpdate rejected - not admin");
          return;
        }

        if (data.target === "config") {
          const config = readConfig();
          const updated = {
            ...config,
            title: data.title ?? config.title,
            date: data.date ?? config.date,
          };

          writeConfig(updated);
          broadcastState();
          log("ADMIN updated config", { title: updated.title, date: updated.date });
        } else {
          const { index, status, name } = data;
          const slots = readSlots();

          if (index < 0 || index >= slots.length) {
            log("WS admin invalid index", index);
            return;
          }

          slots[index] = {
            ...slots[index],
            status: status,
            name: name || "",
            timestamp: status === "free" ? 0 : Date.now(),
          };

          writeSlots(slots);
          broadcastState();

          log("ADMIN updated slot", { index, status, name });
        }
      }

      if (data.type === "verifyAdmin") {
        const { token } = data;
        const config = readConfig();
        const adminToken = process.env.ADMIN_TOKEN || config.admin_token;
        const isValid = token === adminToken;

        if (isValid) {
          ws.isAdmin = true;
        }

        log("ADMIN verification", { success: isValid });

        ws.send(JSON.stringify({
          type: "adminVerified",
          success: isValid,
        }));
      }

      if (data.type === "logoutAdmin") {
        ws.isAdmin = false;
        log("ADMIN logout");

        ws.send(JSON.stringify({
          type: "adminLoggedOut",
        }));
      }
    } catch (e) {
      log("WS error", e.message);
    }
  });

  ws.on("close", () => {
    log("WS disconnected");
  });
});

// ---------- simple logger ----------
const log = (msg, extra = "") => {
  const ts = new Date().toISOString();
  console.log(`[${ts}] ${msg}`, extra || "");
};

// ---------- helpers ----------
function readSlots() {
  return JSON.parse(fs.readFileSync(FILE));
}

function writeSlots(data) {
  fs.writeFileSync(FILE, JSON.stringify(data, null, 2));
}

function readConfig() {
  return JSON.parse(fs.readFileSync(CONFIG_FILE));
}

function writeConfig(data) {
  fs.writeFileSync(CONFIG_FILE, JSON.stringify(data, null, 2));
}

function broadcastState() {
  const slots = readSlots();
  const config = readConfig();

  broadcast({
    type: "state",
    slots,
    config: {
      title: config.title,
      date: config.date,
    },
  });
}

function broadcast(data) {
  wss.clients.forEach((c) => {
    if (c.readyState === 1) {
      c.send(JSON.stringify(data));
    }
  });
}

// ---------- TTL cleanup (server-side) ----------
function cleanupExpiredPending() {
  const slots = readSlots();
  const now = Date.now();

  let changed = false;
  let releasedCount = 0;

  for (let i = 0; i < slots.length; i++) {
    const s = slots[i];

    if (s.status === "pending" && s.timestamp) {
      if (now - s.timestamp > PENDING_TIMEOUT) {
        slots[i] = {
          ...s,
          status: "free",
          name: "",
          timestamp: 0,
        };
        changed = true;
        releasedCount++;
      }
    }
  }

  if (changed) {
    writeSlots(slots);
    broadcast({ type: "state", slots });
    log(`TTL cleanup: ${releasedCount} slot felszabadítva`);
  }
}

setInterval(cleanupExpiredPending, 10 * 1000); // 10 mp-enként ellenőriz

// ---------- REST ----------

// teljes lista lekérés
app.get("/slots", (req, res) => {
  log("GET /slots");
  cleanupExpiredPending();
  res.json(readSlots());
});

// egy slot módosítása index alapján
app.post("/slots/:index", (req, res) => {
  const index = parseInt(req.params.index, 10);
  const { status, name } = req.body;

  const slots = readSlots();

  if (index < 0 || index >= slots.length) {
    log("POST /slots/:index - invalid index", index);
    return res.status(400).send("Invalid index");
  }

  const current = slots[index];

  // 🔐 concurrency guard
  if (status === "pending") {
    if (current.status !== "free") {
      log("REJECT pending - not free", { index, current: current.status });
      return res.status(409).send("Slot not free");
    }

    slots[index] = {
      ...current,
      status: "pending",
      timestamp: Date.now(),
    };

    log("PENDING set", { index });
  }

  if (status === "taken") {
    if (current.status !== "pending") {
      log("REJECT taken - not pending", { index, current: current.status });
      return res.status(409).send("Slot not in pending state");
    }

    slots[index] = {
      ...current,
      status: "taken",
      name: name || "",
      timestamp: Date.now(),
    };

    log("BOOKED", { index, name });
  }

  if (status === "free") {
    slots[index] = {
      ...current,
      status: "free",
      name: "",
      timestamp: 0,
    };

    log("RELEASED", { index });
  }

  writeSlots(slots);
  broadcast({ type: "state", slots });

  res.sendStatus(200);
});

server.listen(3001, () => {
  log(process.env.ADMIN_TOKEN !== undefined ? "Admin token successfuly set!" : "Problem with admin token!");
  log("Backend running on port 3001");
});
