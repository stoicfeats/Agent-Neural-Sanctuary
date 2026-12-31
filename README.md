# KŌYŌ — Agent Neural Sanctuary

A 3D Japanese town that shows what your Claude Code agents are doing right now, and which ones need you.

Each villager is a real Claude Code session on your computer. The ones waiting for an approval or an answer turn amber and move to the top of the list, and the browser tab shows how many there are.

## Run it

You need [Node.js](https://nodejs.org) 20.19 or newer and a recent [Claude Code](https://code.claude.com/docs/en/overview). It works with version 2.1.358, and 2.1.92 is too old. If the page says it could not list sessions, run `claude update`.

```bash
git clone https://github.com/stoicfeats/Agent-Neural-Sanctuary.git
cd Agent-Neural-Sanctuary
npm install
npm start
```

Open <http://localhost:3000>. No API key or account setup is needed.

No agents yet? Select **Live** in the top bar, then **Show the demo town**.

## What you see

| Color | Meaning |
| --- | --- |
| Amber, "Needs you" | Waiting for an approval or an answer |
| Red, "Blocked" | Stopped on an error, such as an expired sign-in |
| Teal, "Working" | Running now |
| Green, "Idle" or "Done" | Finished its turn, or closed in the last 24 hours |

Select an agent to see your last prompt, its latest reply, its task list, and its recent steps. Background and closed sessions also have a terminal command that opens them.

KŌYŌ only watches. It does not approve, stop, or send anything to an agent.

Cloud sessions on claude.ai do not run on your computer, so they do not appear.

## Privacy

- It reads `claude agents --json` and the session files in `~/.claude`. It never changes them.
- The page is served to your own computer only, and refuses requests from other websites.
- Text that looks like an API key is hidden before it reaches the page.
- Your sessions are not sent anywhere. The page does load its fonts from Google Fonts.

## Settings

All optional. Copy `.env.example` to `.env` and edit it. `.env` is ignored by git.

| Setting | Default | What it does |
| --- | --- | --- |
| `PORT` | `3000` | Port to serve on |
| `KOYO_CLAUDE_BIN` | `claude` | Path to the Claude Code command |
| `KOYO_RECENT_HOURS` | `24` | How long closed sessions stay in town |
| `KOYO_DAILY_TOKEN_BUDGET` | none | Shows a "left today" meter for a budget you choose |
| `KOYO_BRIDGE_TOKEN` | none | Token required to report or remove other agents |

"Tokens today" counts input and output in your local session files. It is not your plan limit. Run `/usage` in Claude Code for that.

## Show agents from other tools

Any script can add a villager while KŌYŌ is running:

```bash
node examples/report-agent.mjs
```

It sends `POST /api/bridge/agents` with an `id`, and optionally `name`, `role`, `status` (`working`, `needs_review`, `blocked`, `idle` or `completed`), `attention`, `progress`, `currentTask`, `buildUrl` and `parentId`. Remove one with `DELETE /api/bridge/agents/<id>`. Reported agents disappear after 12 hours without an update.

## Development

```bash
npm run dev        # live reload
npm test
npm run typecheck
```

The session list comes from a [supported command](https://code.claude.com/docs/en/agent-view#list-sessions-as-json). Prompts, replies and task lists come from session files whose format can change between Claude Code versions. If it does, those details may go missing while the status keeps working.
