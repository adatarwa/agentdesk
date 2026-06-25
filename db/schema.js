/**
 * db/schema.js
 *
 * Storage layer for AgentDesk. Uses Node's built-in node:sqlite (Node 22.5+,
 * zero install, zero native compilation) when available, and falls back to
 * a plain JSON file store on older Node versions. This app tracks 1-3
 * agents and a few thousand events at most — a JSON file is genuinely fine
 * at this scale, so the fallback isn't a compromise, it's just simpler.
 */

const path = require("path");
const fs = require("fs");
const os = require("os");

const DB_DIR = path.join(os.homedir(), ".agentdesk");
const SQLITE_PATH = path.join(DB_DIR, "agentdesk.db");
const JSON_PATH = path.join(DB_DIR, "agentdesk.json");

function ensureDir() {
  if (!fs.existsSync(DB_DIR)) fs.mkdirSync(DB_DIR, { recursive: true });
}

function tryNodeSqlite() {
  try {
    const { DatabaseSync } = require("node:sqlite");
    ensureDir();
    const db = new DatabaseSync(SQLITE_PATH);

    db.exec(`
      CREATE TABLE IF NOT EXISTS agents (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        tool TEXT NOT NULL,
        project_path TEXT,
        created_at INTEGER NOT NULL,
        last_seen_at INTEGER,
        status TEXT DEFAULT 'idle',
        daily_budget_cents INTEGER DEFAULT 0
      );

      CREATE TABLE IF NOT EXISTS events (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        agent_id TEXT NOT NULL,
        type TEXT NOT NULL,
        summary TEXT,
        detail TEXT,
        created_at INTEGER NOT NULL
      );

      CREATE TABLE IF NOT EXISTS cost_events (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        agent_id TEXT NOT NULL,
        model TEXT,
        input_tokens INTEGER DEFAULT 0,
        output_tokens INTEGER DEFAULT 0,
        cost_cents REAL DEFAULT 0,
        created_at INTEGER NOT NULL
      );

      CREATE INDEX IF NOT EXISTS idx_events_agent_time ON events(agent_id, created_at);
      CREATE INDEX IF NOT EXISTS idx_cost_agent_time ON cost_events(agent_id, created_at);
    `);

    return wrapSqlite(db);
  } catch (e) {
    return null;
  }
}

function wrapSqlite(db) {
  return {
    backend: "node:sqlite",

    upsertAgent({ id, name, tool, project_path, daily_budget_cents }) {
      const existing = db.prepare("SELECT id FROM agents WHERE id = ?").get(id);
      if (existing) {
        db.prepare("UPDATE agents SET last_seen_at = ?, status = 'active' WHERE id = ?").run(
          Date.now(),
          id
        );
      } else {
        db.prepare(
          `INSERT INTO agents (id, name, tool, project_path, created_at, last_seen_at, status, daily_budget_cents)
           VALUES (?, ?, ?, ?, ?, ?, 'active', ?)`
        ).run(id, name, tool, project_path || null, Date.now(), Date.now(), daily_budget_cents || 0);
      }
    },

    insertEvent({ agent_id, type, summary, detail }) {
      db.prepare(
        "INSERT INTO events (agent_id, type, summary, detail, created_at) VALUES (?, ?, ?, ?, ?)"
      ).run(agent_id, type, summary || null, detail || null, Date.now());
      db.prepare("UPDATE agents SET last_seen_at = ?, status = 'active' WHERE id = ?").run(
        Date.now(),
        agent_id
      );
    },

    insertCost({ agent_id, model, input_tokens, output_tokens, cost_cents }) {
      db.prepare(
        `INSERT INTO cost_events (agent_id, model, input_tokens, output_tokens, cost_cents, created_at)
         VALUES (?, ?, ?, ?, ?, ?)`
      ).run(agent_id, model || null, input_tokens || 0, output_tokens || 0, cost_cents || 0, Date.now());
    },

    getAllAgents() {
      return db.prepare("SELECT * FROM agents ORDER BY last_seen_at DESC").all();
    },

    getRecentEvents(agentId, limit = 8) {
      return db
        .prepare("SELECT type, summary, created_at FROM events WHERE agent_id = ? ORDER BY created_at DESC LIMIT ?")
        .all(agentId, limit);
    },

    getTodayCostCents(agentId, todayStartMs) {
      const row = db
        .prepare("SELECT COALESCE(SUM(cost_cents), 0) as total FROM cost_events WHERE agent_id = ? AND created_at >= ?")
        .get(agentId, todayStartMs);
      return row.total || 0;
    },

    getTodayEventCount(agentId, todayStartMs) {
      const row = db
        .prepare("SELECT COUNT(*) as count FROM events WHERE agent_id = ? AND created_at >= ?")
        .get(agentId, todayStartMs);
      return row.count || 0;
    },

    deleteAgent(id) {
      db.prepare("DELETE FROM events WHERE agent_id = ?").run(id);
      db.prepare("DELETE FROM cost_events WHERE agent_id = ?").run(id);
      db.prepare("DELETE FROM agents WHERE id = ?").run(id);
    },

    updateBudget(id, dailyBudgetCents) {
      db.prepare("UPDATE agents SET daily_budget_cents = ? WHERE id = ?").run(dailyBudgetCents || 0, id);
    },
  };
}

// ---- JSON file fallback (Node < 22.5, no SQLite available) ---------------

function jsonStore() {
  ensureDir();

  function load() {
    if (!fs.existsSync(JSON_PATH)) {
      return { agents: [], events: [], cost_events: [] };
    }
    try {
      return JSON.parse(fs.readFileSync(JSON_PATH, "utf8"));
    } catch {
      return { agents: [], events: [], cost_events: [] };
    }
  }

  function save(data) {
    fs.writeFileSync(JSON_PATH, JSON.stringify(data));
  }

  return {
    backend: "json-file",

    upsertAgent({ id, name, tool, project_path, daily_budget_cents }) {
      const data = load();
      const existing = data.agents.find((a) => a.id === id);
      if (existing) {
        existing.last_seen_at = Date.now();
        existing.status = "active";
      } else {
        data.agents.push({
          id,
          name,
          tool,
          project_path: project_path || null,
          created_at: Date.now(),
          last_seen_at: Date.now(),
          status: "active",
          daily_budget_cents: daily_budget_cents || 0,
        });
      }
      save(data);
    },

    insertEvent({ agent_id, type, summary, detail }) {
      const data = load();
      data.events.push({ agent_id, type, summary: summary || null, detail: detail || null, created_at: Date.now() });
      // Keep at most 500 events per agent so the file doesn't grow unbounded
      const forThisAgent = data.events.filter((e) => e.agent_id === agent_id);
      if (forThisAgent.length > 500) {
        const toRemove = forThisAgent.length - 500;
        let removed = 0;
        data.events = data.events.filter((e) => {
          if (e.agent_id === agent_id && removed < toRemove) {
            removed++;
            return false;
          }
          return true;
        });
      }
      const agent = data.agents.find((a) => a.id === agent_id);
      if (agent) {
        agent.last_seen_at = Date.now();
        agent.status = "active";
      }
      save(data);
    },

    insertCost({ agent_id, model, input_tokens, output_tokens, cost_cents }) {
      const data = load();
      data.cost_events.push({
        agent_id,
        model: model || null,
        input_tokens: input_tokens || 0,
        output_tokens: output_tokens || 0,
        cost_cents: cost_cents || 0,
        created_at: Date.now(),
      });
      save(data);
    },

    getAllAgents() {
      const data = load();
      return [...data.agents].sort((a, b) => (b.last_seen_at || 0) - (a.last_seen_at || 0));
    },

    getRecentEvents(agentId, limit = 8) {
      const data = load();
      return data.events
        .filter((e) => e.agent_id === agentId)
        .sort((a, b) => b.created_at - a.created_at)
        .slice(0, limit)
        .map(({ type, summary, created_at }) => ({ type, summary, created_at }));
    },

    getTodayCostCents(agentId, todayStartMs) {
      const data = load();
      return data.cost_events
        .filter((c) => c.agent_id === agentId && c.created_at >= todayStartMs)
        .reduce((sum, c) => sum + (c.cost_cents || 0), 0);
    },

    getTodayEventCount(agentId, todayStartMs) {
      const data = load();
      return data.events.filter((e) => e.agent_id === agentId && e.created_at >= todayStartMs).length;
    },

    deleteAgent(id) {
      const data = load();
      data.agents = data.agents.filter((a) => a.id !== id);
      data.events = data.events.filter((e) => e.agent_id !== id);
      data.cost_events = data.cost_events.filter((c) => c.agent_id !== id);
      save(data);
    },

    updateBudget(id, dailyBudgetCents) {
      const data = load();
      const agent = data.agents.find((a) => a.id === id);
      if (agent) agent.daily_budget_cents = dailyBudgetCents || 0;
      save(data);
    },
  };
}

function initDb() {
  const sqlite = tryNodeSqlite();
  if (sqlite) {
    console.log("  Storage: node:sqlite (" + SQLITE_PATH + ")");
    return sqlite;
  }
  console.log("  Storage: JSON file fallback (" + JSON_PATH + ") — node:sqlite unavailable on this Node version");
  return jsonStore();
}

module.exports = { initDb, DB_DIR };
