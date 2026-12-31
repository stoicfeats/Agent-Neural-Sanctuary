// Shows an agent that is not a Claude Code session in the town.
// Usage: node examples/report-agent.mjs
const url = process.env.KOYO_URL ?? 'http://localhost:3000';
const token = process.env.KOYO_BRIDGE_TOKEN;

const res = await fetch(`${url}/api/bridge/agents`, {
  method: 'POST',
  headers: {
    'Content-Type': 'application/json',
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
  },
  body: JSON.stringify({
    id: 'nightly-build',
    name: 'Nightly build',
    role: 'CI script',
    status: 'needs_review',
    attention: 'Two screenshots changed.',
    progress: 80,
    currentTask: 'Comparing screenshots',
    buildUrl: 'http://localhost:5173',
  }),
});
console.log(res.status, await res.json());
