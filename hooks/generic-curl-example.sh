#!/bin/bash
# hooks/generic-curl-example.sh
#
# Minimal AgentDesk integration for any CLI agent that can run a shell
# command on an event (Codex, Cursor, custom bash agents). No Node.js
# dependency — just curl.
#
# Usage: call this from your agent's hook/event system with:
#   AGENT_NAME=my-agent EVENT_TYPE=tool_use EVENT_SUMMARY="ran a build" ./generic-curl-example.sh

AGENTDESK_URL="${AGENTDESK_URL:-http://localhost:4500}"
AGENT_NAME="${AGENT_NAME:-generic-agent}"
EVENT_TYPE="${EVENT_TYPE:-activity}"
EVENT_SUMMARY="${EVENT_SUMMARY:-}"
PROJECT_PATH="${PROJECT_PATH:-$(pwd)}"

# Register (idempotent — safe to call every time)
AGENT_ID=$(curl -s -X POST "$AGENTDESK_URL/api/agents/register" \
  -H "Content-Type: application/json" \
  -d "{\"name\":\"$AGENT_NAME\",\"tool\":\"generic\",\"project_path\":\"$PROJECT_PATH\"}" \
  | grep -o '"agent_id":"[^"]*"' | cut -d'"' -f4)

if [ -z "$AGENT_ID" ]; then
  # AgentDesk not running — exit quietly, never block the agent
  exit 0
fi

# Report the event
curl -s -X POST "$AGENTDESK_URL/api/events" \
  -H "Content-Type: application/json" \
  -d "{\"agent_id\":\"$AGENT_ID\",\"type\":\"$EVENT_TYPE\",\"summary\":\"$EVENT_SUMMARY\"}" \
  > /dev/null

exit 0
