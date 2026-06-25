/**
 * public/app.js
 * Polls the local AgentDesk API every 3 seconds and renders agent cards.
 * No build step, no framework — plain JS for a dashboard this small.
 */

const POLL_INTERVAL_MS = 3000;

function timeAgo(ts) {
  if (!ts) return "never";
  const diff = Date.now() - ts;
  const sec = Math.floor(diff / 1000);
  if (sec < 60) return `${sec}s ago`;
  const min = Math.floor(sec / 60);
  if (min < 60) return `${min}m ago`;
  const hr = Math.floor(min / 60);
  return `${hr}h ago`;
}

function formatCents(cents) {
  return `$${(cents / 100).toFixed(2)}`;
}

function eventIcon(type) {
  switch (type) {
    case "session_start": return "ti-player-play";
    case "session_stop": return "ti-player-stop";
    case "tool_use": return "ti-tool";
    case "subagent_stop": return "ti-git-branch";
    default: return "ti-bolt";
  }
}

function renderAgentCard(agent) {
  const statusLabel = agent.status;

  let budgetHtml;
  if (agent.daily_budget_cents > 0) {
    const pct = Math.min(agent.budget_percent, 100);
    const barClass = agent.over_budget ? "over" : pct > 80 ? "warning" : "";
    const amountClass = agent.over_budget ? "over" : "";
    budgetHtml = `
      <div class="budget-section">
        <div class="budget-row">
          <span class="budget-label">Today's spend</span>
          <span class="budget-amount ${amountClass}">
            ${formatCents(agent.today_cost_cents)} / ${formatCents(agent.daily_budget_cents)}
          </span>
        </div>
        <div class="budget-bar">
          <div class="budget-bar-fill ${barClass}" style="width:${pct}%"></div>
        </div>
      </div>`;
  } else {
    budgetHtml = `
      <div class="budget-section">
        <div class="budget-row">
          <span class="budget-label">Today's spend</span>
          <span class="budget-amount">${formatCents(agent.today_cost_cents)}</span>
        </div>
        <div class="no-budget">No daily budget set</div>
      </div>`;
  }

  const eventsHtml = agent.recent_events.length
    ? agent.recent_events
        .map(
          (e) => `
        <div class="event-row">
          <span class="event-summary"><i class="ti ${eventIcon(e.type)}" style="margin-right:6px;color:var(--text-muted)"></i>${escapeHtml(e.summary || e.type)}</span>
          <span class="event-time">${timeAgo(e.created_at)}</span>
        </div>`
        )
        .join("")
    : `<div class="no-events">No activity yet</div>`;

  return `
    <div class="agent-card" data-agent-id="${agent.id}">
      <div class="agent-card-header">
        <div>
          <div class="agent-name">
            <span class="status-dot ${statusLabel}"></span>
            ${escapeHtml(agent.name)}
          </div>
          <div class="agent-tool">${escapeHtml(agent.tool)}${agent.project_path ? " · " + escapeHtml(shortenPath(agent.project_path)) : ""}</div>
        </div>
        <div style="display:flex;align-items:center;gap:8px;">
          <span class="status-label ${statusLabel}">${statusLabel}</span>
          <button class="remove-btn" onclick="removeAgent('${agent.id}')" aria-label="Remove agent">
            <i class="ti ti-trash"></i>
          </button>
        </div>
      </div>

      ${budgetHtml}

      <div class="event-list">
        <div class="event-list-title">
          Recent activity
          <span class="event-count-pill">${agent.today_event_count} today</span>
        </div>
        ${eventsHtml}
      </div>
    </div>`;
}

function shortenPath(p) {
  const parts = p.split("/");
  if (parts.length <= 3) return p;
  return ".../" + parts.slice(-2).join("/");
}

function escapeHtml(str) {
  const div = document.createElement("div");
  div.textContent = str;
  return div.innerHTML;
}

async function removeAgent(id) {
  if (!confirm("Remove this agent and its history?")) return;
  await fetch(`/api/agents/${id}`, { method: "DELETE" });
  refresh();
}

async function refresh() {
  try {
    const res = await fetch("/api/dashboard");
    const data = await res.json();

    document.getElementById("server-status").textContent = `${data.agents.length} agent${data.agents.length === 1 ? "" : "s"} tracked`;

    const grid = document.getElementById("agent-grid");
    const empty = document.getElementById("empty-state");

    if (data.agents.length === 0) {
      grid.innerHTML = "";
      empty.style.display = "block";
    } else {
      empty.style.display = "none";
      grid.innerHTML = data.agents.map(renderAgentCard).join("");
    }
  } catch (e) {
    document.getElementById("server-status").textContent = "connection lost";
  }
}

refresh();
setInterval(refresh, POLL_INTERVAL_MS);
