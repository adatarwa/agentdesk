# Wiring AgentDesk into Claude Code

AgentDesk reads from a tiny hook script — there's no SDK and no daemon to install inside Claude Code itself.

## 1. Make the hook executable

```bash
chmod +x hooks/claude-code-hook.js
```

## 2. Add hooks to your Claude Code settings

Edit `~/.claude/settings.json` (personal, all projects) or `.claude/settings.json` (project-only) and add:

```json
{
  "hooks": {
    "SessionStart": [
      {
        "hooks": [
          {
            "type": "command",
            "command": "node /absolute/path/to/agentdesk/hooks/claude-code-hook.js"
          }
        ]
      }
    ],
    "PostToolUse": [
      {
        "hooks": [
          {
            "type": "command",
            "command": "node /absolute/path/to/agentdesk/hooks/claude-code-hook.js"
          }
        ]
      }
    ],
    "Stop": [
      {
        "hooks": [
          {
            "type": "command",
            "command": "node /absolute/path/to/agentdesk/hooks/claude-code-hook.js"
          }
        ]
      }
    ]
  }
}
```

Replace `/absolute/path/to/agentdesk` with wherever you cloned this repo.

## 3. Optional: name the agent and set a budget

If you're running multiple Claude Code sessions and want them to show up as
distinct agents on the dashboard, set environment variables before starting
each session:

```bash
AGENTDESK_NAME="claude-billing-refactor" AGENTDESK_BUDGET_CENTS=500 claude
```

This registers the agent as `claude-billing-refactor` with a $5.00/day budget.
Leave `AGENTDESK_NAME` unset and every session reports as `claude-code` (fine
if you only run one at a time).

## 4. Start AgentDesk before your session

```bash
cd agentdesk
npm install
npm start
```

Then open `http://localhost:4500`. If AgentDesk isn't running, the hook
fails silently — Claude Code is never blocked by AgentDesk being offline.

## For other tools (Codex, Cursor, bash agents)

Any tool that can run a shell command on an event can report to AgentDesk —
it's just an HTTP POST. See `hooks/generic-curl-example.sh` for the minimal
version with no Node.js dependency, usable from any CLI agent's hook system.
