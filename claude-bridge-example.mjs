// Example helper showing how your local Claude Code hooks or scripts
// can stream live sub-agent state and local build URLs into KŌYŌ.
// Run with: node claude-bridge-example.mjs

const BASE_URL = process.env.KOYO_URL || 'http://localhost:3000';
const TOKEN = process.env.CLAUDE_BRIDGE_TOKEN || '';

const headers = {
  'Content-Type': 'application/json',
  ...(TOKEN ? { Authorization: `Bearer ${TOKEN}` } : {}),
};

async function reportAgent(agent) {
  const res = await fetch(`${BASE_URL}/api/bridge/agents`, {
    method: 'POST',
    headers,
    body: JSON.stringify(agent),
  });
  console.log('Agent sync:', res.status, await res.json());
}

async function reportUsage(usage) {
  const res = await fetch(`${BASE_URL}/api/bridge/usage`, {
    method: 'POST',
    headers,
    body: JSON.stringify(usage),
  });
  console.log('Usage sync:', res.status, await res.json());
}

await reportAgent({
  id: 'code-architect',
  name: 'code-architect',
  role: 'Full-Stack Implementation',
  status: 'working',
  progress: 72,
  currentTask: 'Shipping real-time bridge route tests',
  buildUrl: 'http://localhost:5173',
});

await reportUsage({
  usedTokens: 42800,
  budgetTokens: 200000,
  requestsToday: 11,
  resetWindow: 'Resets daily 00:00 UTC',
});
