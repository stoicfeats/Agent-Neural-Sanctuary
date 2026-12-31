# KŌYŌ — Agent Neural Sanctuary

An interactive 3D Japanese town diorama for visually observing, orchestrating, and inspecting your Claude agents and sub-agents in real time.

## Run Locally

1. Install dependencies:
   ```bash
   npm install
   ```
2. Copy `.env.example` to `.env` and add your Claude API key (stays strictly server-side):
   ```bash
   cp .env.example .env
   ```
   Set `ANTHROPIC_API_KEY` inside `.env` (and optionally adjust `CLAUDE_MODEL` or `CLAUDE_DAILY_TOKEN_BUDGET`).
3. Start the sanctuary + local Claude bridge server:
   ```bash
   npm run dev
   ```
4. Open `http://localhost:3000`.

## Connect Your Running Claude Agents / Hooks

Any local Claude Code hook, workflow script, or MCP server can stream real-time status, progress, and local build preview links directly into the 3D town:

```bash
node claude-bridge-example.mjs
```

Or send a JSON update straight to `POST http://localhost:3000/api/bridge/agents`:

```json
{
  "id": "code-architect",
  "name": "code-architect",
  "role": "Full-Stack Implementation",
  "status": "working",
  "progress": 78,
  "currentTask": "Building checkout API endpoints",
  "buildUrl": "http://localhost:5173"
}
```

If you set `CLAUDE_BRIDGE_TOKEN` in `.env`, include `-H "Authorization: Bearer $CLAUDE_BRIDGE_TOKEN"` in your hook requests.

## Sync Usage Meter Above Claude-Core

Whenever you send prompts through the app with `ANTHROPIC_API_KEY` configured, real token counts from Anthropic automatically update the remaining quota meter hovering above **Claude-Core**. You can also push custom quota snapshots from your CLI/account tooling via `POST http://localhost:3000/api/bridge/usage`:

```json
{
  "usedTokens": 48200,
  "budgetTokens": 200000,
  "requestsToday": 14,
  "resetWindow": "Daily 00:00 UTC"
}
```
