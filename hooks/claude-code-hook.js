#!/usr/bin/env node
/**
 * hooks/claude-code-hook.js
 *
 * A small script you wire into Claude Code's hook system (PostToolUse,
 * SessionStart, Stop) so every meaningful action gets reported to your
 * local AgentDesk server. This is the only "integration" AgentDesk needs —
 * one script, no SDK, no daemon.
 *
 * Setup: see hooks/README.md for exact Claude Code settings.json wiring.
 */

const AGENTDESK_URL = process.env.AGENTDESK_URL || "http://localhost:4500";
const AGENT_NAME = process.env.AGENTDESK_NAME || "claude-code";
const DAILY_BUDGET_CENTS = parseInt(process.env.AGENTDESK_BUDGET_CENTS || "0", 10);

// Claude Code passes hook input as JSON on stdin
function readStdin() {
  return new Promise((resolve) => {
    let data = "";
    process.stdin.on("data", (chunk) => (data += chunk));
    process.stdin.on("end", () => {
      try {
        resolve(JSON.parse(data));
      } catch {
        resolve({});
      }
    });
    // If there's no stdin (e.g. manual test run), resolve quickly
    setTimeout(() => resolve({}), 200);
  });
}

async function post(pathname, body) {
  try {
    await fetch(`${AGENTDESK_URL}${pathname}`, {
      method: pathname.includes("agents/") && pathname.includes("budget") ? "PATCH" : "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
  } catch (e) {
    // AgentDesk not running — fail silently, never block the agent's work
  }
}

async function registerAgent(projectPath) {
  try {
    const res = await fetch(`${AGENTDESK_URL}/api/agents/register`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name: AGENT_NAME,
        tool: "claude-code",
        project_path: projectPath,
        daily_budget_cents: DAILY_BUDGET_CENTS,
      }),
    });
    const data = await res.json();
    return data.agent_id;
  } catch {
    return null;
  }
}

async function main() {
  const input = await readStdin();
  const hookEvent = input.hook_event_name || process.argv[2] || "unknown";
  const projectPath = input.cwd || process.cwd();

  const agentId = await registerAgent(projectPath);
  if (!agentId) {
    // Server not running, nothing more to do
    process.exit(0);
  }

  let type = "activity";
  let summary = "";

  switch (hookEvent) {
    case "SessionStart":
      type = "session_start";
      summary = `Session started in ${projectPath}`;
      break;
    case "PostToolUse":
      type = "tool_use";
      summary = input.tool_name ? `Used ${input.tool_name}` : "Used a tool";
      break;
    case "Stop":
      type = "session_stop";
      summary = "Session ended";
      break;
    case "SubagentStop":
      type = "subagent_stop";
      summary = "Subagent finished";
      break;
    default:
      type = "activity";
      summary = hookEvent;
  }

  await post("/api/events", {
    agent_id: agentId,
    type,
    summary,
    detail: JSON.stringify(input).slice(0, 2000),
  });

  process.exit(0);
}

main();
