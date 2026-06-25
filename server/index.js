/**
 * server/index.js
 * AgentDesk local server. Serves the dashboard UI and a small JSON API
 * backed by either node:sqlite or a JSON file (see db/schema.js). No
 * auth — this binds to localhost only and is meant for a single
 * person's machine.
 */

const express = require("express");
const path = require("path");
const crypto = require("crypto");
const { initDb } = require("../db/schema");

const PORT = process.env.AGENTDESK_PORT || 4500;
const IDLE_THRESHOLD_MS = 10 * 60 * 1000; // 10 minutes with no event = idle

const store = initDb();
const app = express();

app.use(express.json());
app.use(express.static(path.join(__dirname, "..", "public")));

// ---- Helpers ----------------------------------------------------------

function computeStatus(lastSeenAt) {
  if (!lastSeenAt) return "unknown";
  const elapsed = Date.now() - lastSeenAt;
  if (elapsed < 2 * 60 * 1000) return "active";
  if (elapsed < IDLE_THRESHOLD_MS) return "idle";
  return "offline";
}

function todayStartMs() {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  return d.getTime();
}

// ---- Agent registration ------------------------------------------------

app.post("/api/agents/register", (req, res) => {
  const { name, tool, project_path, daily_budget_cents } = req.body;
  if (!name || !tool) {
    return res.status(400).json({ error: "name and tool are required" });
  }

  const id = crypto
    .createHash("sha1")
    .update(`${name}:${tool}:${project_path || ""}`)
    .digest("hex")
    .slice(0, 12);

  store.upsertAgent({ id, name, tool, project_path, daily_budget_cents });

  res.json({ agent_id: id });
});

// ---- Event ingestion ----------------------------------------------------

app.post("/api/events", (req, res) => {
  const { agent_id, type, summary, detail } = req.body;
  if (!agent_id || !type) {
    return res.status(400).json({ error: "agent_id and type are required" });
  }

  store.insertEvent({ agent_id, type, summary, detail });
  res.json({ ok: true });
});

// ---- Cost ingestion ------------------------------------------------------

app.post("/api/costs", (req, res) => {
  const { agent_id, model, input_tokens, output_tokens, cost_cents } = req.body;
  if (!agent_id) {
    return res.status(400).json({ error: "agent_id is required" });
  }

  store.insertCost({ agent_id, model, input_tokens, output_tokens, cost_cents });
  res.json({ ok: true });
});

// ---- Dashboard read API --------------------------------------------------

app.get("/api/dashboard", (req, res) => {
  const agents = store.getAllAgents();
  const todayStart = todayStartMs();

  const result = agents.map((agent) => {
    const status = computeStatus(agent.last_seen_at);
    const recentEvents = store.getRecentEvents(agent.id, 8);
    const spentCents = store.getTodayCostCents(agent.id, todayStart);
    const todayEventCount = store.getTodayEventCount(agent.id, todayStart);

    const budgetCents = agent.daily_budget_cents || 0;
    const budgetPercent = budgetCents > 0 ? Math.round((spentCents / budgetCents) * 100) : null;

    return {
      id: agent.id,
      name: agent.name,
      tool: agent.tool,
      project_path: agent.project_path,
      status,
      last_seen_at: agent.last_seen_at,
      recent_events: recentEvents,
      today_cost_cents: spentCents,
      today_event_count: todayEventCount,
      daily_budget_cents: budgetCents,
      budget_percent: budgetPercent,
      over_budget: budgetCents > 0 && spentCents > budgetCents,
    };
  });

  res.json({ agents: result, server_time: Date.now() });
});

app.delete("/api/agents/:id", (req, res) => {
  store.deleteAgent(req.params.id);
  res.json({ ok: true });
});

app.patch("/api/agents/:id/budget", (req, res) => {
  store.updateBudget(req.params.id, req.body.daily_budget_cents);
  res.json({ ok: true });
});

app.listen(PORT, "127.0.0.1", () => {
  console.log(`\n  AgentDesk running at http://localhost:${PORT}\n`);
});
