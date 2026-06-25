# 🖥️ AgentDesk

**A lightweight local dashboard for 1-3 AI coding agents — status, activity, and cost burn, with zero setup.**

[Paperclip](https://github.com/paperclipai/paperclip) is built for running a company made of 20 agents — org charts, governance, multi-tenant isolation. Most people don't have that problem. Most people have **one or two Claude Code sessions open** and just want to glance at a screen and know: is it still working, what did it just do, and am I about to blow my daily budget.

AgentDesk is that screen. No database server, no auth, no org chart. Clone it, run one command, and a dashboard opens on `localhost` showing every agent that's reported in — pulled together from a one-line hook script with zero required dependencies.

---

## What it actually does

- **Live status per agent** — active (green), idle (amber), offline (gray), based on when it last reported an event
- **Recent activity feed** — last 8 events per agent (session start/stop, tool use), refreshed every 3 seconds
- **Daily cost tracking** — optional per-agent budget in cents, with a burn-down bar that turns amber at 80% and red over budget
- **Works with anything that can run a shell command** — Claude Code hooks ship ready to use; a generic `curl`-based script covers Codex, Cursor, or any custom CLI agent

## What it deliberately doesn't do

No org charts, no governance/approval workflows, no multi-company isolation, no plugin system. If you need any of that — or you're coordinating a dozen-plus agents as an actual company — use [Paperclip](https://github.com/paperclipai/paperclip) instead. AgentDesk is the tool for the 95% of people who have 1-3 agents and want visibility, not infrastructure.

---

## Quickstart

```bash
git clone https://github.com/adatarwa/agentdesk.git
cd agentdesk
npm install
npm start
```

Open `http://localhost:4500`. You'll see an empty state until you wire up a hook (next section) — that's expected, there's nothing to show yet.

**Requirements:** Node.js 18+. No database to install — AgentDesk uses Node's built-in `node:sqlite` (Node 22.5+) automatically, and falls back to a plain JSON file on older Node versions with zero loss of functionality. There is no native compilation step and no `npm install` failure mode tied to your platform.

---

## Connect Claude Code

1. Make the hook executable:
   ```bash
   chmod +x hooks/claude-code-hook.js
   ```

2. Add it to `~/.claude/settings.json`:
   ```json
   {
     "hooks": {
       "SessionStart": [{ "hooks": [{ "type": "command", "command": "node /absolute/path/to/agentdesk/hooks/claude-code-hook.js" }] }],
       "PostToolUse":  [{ "hooks": [{ "type": "command", "command": "node /absolute/path/to/agentdesk/hooks/claude-code-hook.js" }] }],
       "Stop":         [{ "hooks": [{ "type": "command", "command": "node /absolute/path/to/agentdesk/hooks/claude-code-hook.js" }] }]
     }
   }
   ```

3. Start a Claude Code session. It shows up on the dashboard within a few seconds.

Full details, including how to name multiple concurrent agents and set per-agent budgets, are in [`hooks/README.md`](hooks/README.md).

## Connect anything else

Any CLI agent that can run a shell command on an event can report to AgentDesk — it's a plain HTTP POST. See [`hooks/generic-curl-example.sh`](hooks/generic-curl-example.sh) for a dependency-free version that works from Codex, Cursor, or a custom bash-based agent.

---

## API reference

| Endpoint | Method | Purpose |
|---|---|---|
| `/api/agents/register` | POST | Register/heartbeat an agent. Idempotent — safe to call on every event. |
| `/api/events` | POST | Log an activity event (`session_start`, `tool_use`, `session_stop`, etc.) |
| `/api/costs` | POST | Log a cost event (tokens + cost in cents) |
| `/api/dashboard` | GET | Full aggregated state — what the UI polls every 3s |
| `/api/agents/:id` | DELETE | Remove an agent and its history |
| `/api/agents/:id/budget` | PATCH | Update an agent's daily budget |

All requests are local-only (the server binds to `127.0.0.1`). There's no auth because there's no network exposure to authenticate against.

---

## How it's built

```
agentdesk/
├── server/index.js       — Express server, all routes, binds to localhost only
├── db/schema.js          — storage layer: node:sqlite, falls back to JSON file
├── hooks/
│   ├── claude-code-hook.js       — Claude Code hook (SessionStart/PostToolUse/Stop)
│   ├── generic-curl-example.sh   — dependency-free version for any CLI agent
│   └── README.md                 — exact settings.json wiring
├── public/
│   ├── index.html        — single page, no framework
│   ├── app.js            — polls /api/dashboard every 3s, renders cards
│   └── styles.css
└── package.json           — one runtime dependency: express
```

Every endpoint above was exercised end-to-end during development — register, event, cost, dashboard aggregation (including budget percentage math), update, and delete all verified against both the `node:sqlite` and JSON-file storage backends, plus both hook scripts (Node and bash) tested with realistic input.

---

## Why no database server

A real multi-tenant orchestration platform (like Paperclip) needs Postgres — it's tracking org structures, governance state, and audit trails across potentially many companies. AgentDesk tracks a handful of agents and a few thousand events on one person's laptop. A 50MB SQLite file or even a JSON file handles that scale with zero operational overhead. Adding Postgres here would be solving a problem nobody asked for.

---

## Roadmap

- [ ] Desktop notification when an agent goes idle mid-task or exceeds budget
- [ ] Per-agent event detail view (click a card to see full history, not just last 8)
- [ ] Weekly cost summary export
- [ ] Codex and Cursor-specific hook examples (currently generic curl covers both)
- [ ] Optional Slack webhook on budget breach

---

## Contributing

The most valuable contributions: hook scripts for other agent tools, a notifications backend, or a second view (e.g. a cost-over-time chart). Keep the zero-dependency philosophy — if a contribution needs a database server or auth system, it's probably out of scope for this project (consider whether it belongs in Paperclip instead).

---

## License

MIT

---

*A lighter-weight companion in spirit to [Paperclip](https://github.com/paperclipai/paperclip) — for when you have agents, not a company.*
