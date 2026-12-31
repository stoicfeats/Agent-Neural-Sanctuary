import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express, { type NextFunction, type Request, type Response } from 'express';
import type { LiveSnapshot } from '../src/types/agent';
import { BridgeAgents } from './bridge';
import { byUrgency, createSessionSource, defaultConfigDir, listCliSessions } from './sessions';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const envFile = path.join(ROOT, '.env');
if (fs.existsSync(envFile)) process.loadEnvFile(envFile);

const positive = (raw: string | undefined): number | null => (Number(raw) > 0 ? Number(raw) : null);
const PORT = positive(process.env.PORT) ?? 3000;
// This page shows your prompts, so it is only ever served to this computer.
const HOST = '127.0.0.1';
const isProd = process.argv.includes('--prod');
const CACHE_MS = 2500;

const readSessions = createSessionSource({
  configDir: defaultConfigDir(),
  recentHours: positive(process.env.KOYO_RECENT_HOURS) ?? 24,
  dailyBudget: positive(process.env.KOYO_DAILY_TOKEN_BUDGET),
  listSessions: () => listCliSessions(),
});
const bridge = new BridgeAgents();

let cached: { at: number; value: Promise<LiveSnapshot> } | null = null;
function currentSnapshot(): Promise<LiveSnapshot> {
  if (!cached || Date.now() - cached.at > CACHE_MS) {
    const entry = { at: Date.now(), value: readSessions() };
    entry.value.then(
      () => (entry.at = Date.now()),
      () => (cached = null),
    );
    cached = entry;
  }
  return cached.value;
}

/** Blocks other websites from reaching this server through your browser. */
function localOnly(req: Request, res: Response, next: NextFunction): void {
  const allowed = [`localhost:${PORT}`, `127.0.0.1:${PORT}`];
  const origin = req.headers.origin;
  const sameOrigin = !origin || allowed.some((h) => origin === `http://${h}`);
  if (allowed.includes(req.headers.host ?? '') && sameOrigin) next();
  else res.status(403).json({ error: 'KŌYŌ only answers requests from this computer.' });
}

function bridgeAuth(req: Request, res: Response, next: NextFunction): void {
  const token = process.env.KOYO_BRIDGE_TOKEN;
  if (!token || req.headers.authorization === `Bearer ${token}`) next();
  else res.status(401).json({ error: 'Missing or wrong bridge token.' });
}

const app = express();
app.disable('x-powered-by');
app.use(localOnly);
app.use(express.json({ limit: '64kb' }));

app.get('/api/agents', async (_req, res) => {
  try {
    const snapshot = await currentSnapshot();
    res.json({ ...snapshot, agents: [...snapshot.agents, ...bridge.list()].sort(byUrgency) });
  } catch {
    res.status(500).json({ error: 'Could not read Claude Code sessions.' });
  }
});

app.post('/api/bridge/agents', bridgeAuth, (req, res) => {
  const agent = bridge.upsert((req.body ?? {}) as Record<string, unknown>);
  if (agent) res.json({ ok: true, agent });
  else res.status(400).json({ error: 'Send JSON with an "id".' });
});

app.delete('/api/bridge/agents/:id', bridgeAuth, (req, res) => {
  res.json({ ok: bridge.remove(req.params.id) });
});

const server = http.createServer(app);
if (isProd) {
  const dist = path.join(ROOT, 'dist');
  app.use(express.static(dist));
} else {
  const { createServer } = await import('vite');
  const vite = await createServer({
    root: ROOT,
    server: { middlewareMode: true, hmr: { server } },
    appType: 'spa',
  });
  app.use(vite.middlewares);
}

server.on('error', (error: NodeJS.ErrnoException) => {
  console.error(
    error.code === 'EADDRINUSE'
      ? `Port ${PORT} is already in use. Run with another one, for example: PORT=3100 npm start`
      : error.message,
  );
  process.exit(1);
});
server.listen(PORT, HOST, () => console.log(`KŌYŌ is running at http://localhost:${PORT}`));
