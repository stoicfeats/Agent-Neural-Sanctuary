import 'dotenv/config';
import express, { type Request, type Response, type NextFunction } from 'express';
import fs from 'fs';
import path from 'path';
import JSZip from 'jszip';
import { createServer as createViteServer } from 'vite';

const PORT = Number(process.env.PORT || 3000);
const isProd = process.env.NODE_ENV === 'production';
const ROOT_DIR = process.cwd();

const ALLOWED_STATUSES = new Set([
  'working',
  'needs_review',
  'blocked',
  'idle',
  'completed',
]);

interface UsageSnapshot {
  usedTokens: number;
  budgetTokens: number;
  requestsToday: number;
  inputTokens: number;
  outputTokens: number;
  estimatedCostUsd: number;
  model: string;
  resetWindow: string;
  source: 'anthropic' | 'bridge' | 'estimated';
  lastUpdated: string;
}

interface BridgeAgentUpdate {
  id: string;
  name: string;
  role: string;
  status: 'working' | 'needs_review' | 'blocked' | 'idle' | 'completed';
  progress: number;
  currentTask: string;
  buildUrl?: string;
  parentId?: string | null;
  updatedAt: string;
}

const DEFAULT_MODEL = process.env.CLAUDE_MODEL || 'claude-sonnet-4-20250514';
const DEFAULT_BUDGET = Math.max(
  1000,
  Number(process.env.CLAUDE_DAILY_TOKEN_BUDGET || 200000) || 200000,
);

const usageState: UsageSnapshot = {
  usedTokens: 48200,
  budgetTokens: DEFAULT_BUDGET,
  requestsToday: 14,
  inputTokens: 31400,
  outputTokens: 16800,
  estimatedCostUsd: 0.35,
  model: DEFAULT_MODEL,
  resetWindow: 'Resets daily 00:00 UTC',
  source: process.env.ANTHROPIC_API_KEY ? 'anthropic' : 'estimated',
  lastUpdated: new Date().toISOString(),
};

const bridgeAgents = new Map<string, BridgeAgentUpdate>();
let lastBridgeSync: string | null = null;

function sanitizeHttpUrl(raw: unknown): string | undefined {
  if (typeof raw !== 'string') return undefined;
  const trimmed = raw.trim();
  if (!trimmed) return undefined;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
      return parsed.toString();
    }
    return undefined;
  } catch {
    return undefined;
  }
}

function estimateCostUsd(inputTokens: number, outputTokens: number): number {
  // Approximate Sonnet-tier pricing: $3 / 1M input, $15 / 1M output
  return Number(((inputTokens / 1_000_000) * 3 + (outputTokens / 1_000_000) * 15).toFixed(4));
}

function formatUsageResponse() {
  const remainingTokens = Math.max(0, usageState.budgetTokens - usageState.usedTokens);
  const remainingPct = Math.max(
    0,
    Math.min(100, Math.round((remainingTokens / Math.max(1, usageState.budgetTokens)) * 100)),
  );
  return {
    ...usageState,
    remainingTokens,
    remainingPct,
    connected: Boolean(process.env.ANTHROPIC_API_KEY),
  };
}

function checkBridgeAuth(req: Request, res: Response, next: NextFunction): void {
  const expected = process.env.CLAUDE_BRIDGE_TOKEN;
  if (!expected) {
    next();
    return;
  }
  const auth = req.headers.authorization || '';
  if (auth === `Bearer ${expected}`) {
    next();
    return;
  }
  res.status(401).json({ error: 'Invalid or missing bridge authorization token.' });
}

function collectProjectFiles(zip: JSZip, relativeDir: string): void {
  const absDir = path.resolve(ROOT_DIR, relativeDir);
  if (!absDir.startsWith(ROOT_DIR + path.sep) && absDir !== ROOT_DIR) return;
  if (!fs.existsSync(absDir)) return;

  const entries = fs.readdirSync(absDir, { withFileTypes: true });
  for (const entry of entries) {
    const name = entry.name;
    if (
      name === 'node_modules' ||
      name === 'dist' ||
      name === '.git' ||
      name === '.playwright-cli' ||
      name === '.aistudio' ||
      name === '.env' ||
      name.startsWith('.env.local') ||
      name.endsWith('.log')
    ) {
      continue;
    }
    const relPath = relativeDir ? `${relativeDir}/${name}` : name;
    const absPath = path.resolve(ROOT_DIR, relPath);
    if (!absPath.startsWith(ROOT_DIR + path.sep)) continue;

    if (entry.isDirectory()) {
      collectProjectFiles(zip, relPath);
    } else if (entry.isFile()) {
      zip.file(relPath, fs.readFileSync(absPath));
    }
  }
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '512kb' }));

  app.get('/api/bridge/status', (_req: Request, res: Response) => {
    const hasKey = Boolean(process.env.ANTHROPIC_API_KEY);
    res.json({
      connected: hasKey,
      mode: hasKey ? 'live' : 'local-demo',
      model: usageState.model,
      hasBridgeAuth: Boolean(process.env.CLAUDE_BRIDGE_TOKEN),
      syncedAgentCount: bridgeAgents.size,
      lastSync: lastBridgeSync,
      usage: formatUsageResponse(),
    });
  });

  app.get('/api/bridge/agents', (_req: Request, res: Response) => {
    res.json({
      agents: Array.from(bridgeAgents.values()),
      lastSync: lastBridgeSync,
    });
  });

  app.post('/api/bridge/agents', checkBridgeAuth, (req: Request, res: Response) => {
    const body = req.body as Record<string, unknown>;
    const id = typeof body.id === 'string' ? body.id.trim().slice(0, 80) : '';
    const name = typeof body.name === 'string' ? body.name.trim().slice(0, 80) : id;
    const role = typeof body.role === 'string' ? body.role.trim().slice(0, 120) : 'Claude Sub-Agent';
    const rawStatus = typeof body.status === 'string' ? body.status : 'working';
    const status = (ALLOWED_STATUSES.has(rawStatus) ? rawStatus : 'working') as BridgeAgentUpdate['status'];
    const rawProg = Number(body.progress);
    const progress = Number.isFinite(rawProg)
      ? Math.max(0, Math.min(100, Math.round(rawProg)))
      : 50;
    const currentTask =
      typeof body.currentTask === 'string'
        ? body.currentTask.trim().slice(0, 400)
        : 'Running synced local task.';
    const buildUrl = sanitizeHttpUrl(body.buildUrl);
    const parentId = typeof body.parentId === 'string' ? body.parentId.trim().slice(0, 80) : null;

    if (!id) {
      res.status(400).json({ error: 'Agent id is required.' });
      return;
    }

    const updated: BridgeAgentUpdate = {
      id,
      name,
      role,
      status,
      progress,
      currentTask,
      buildUrl,
      parentId,
      updatedAt: new Date().toISOString(),
    };
    bridgeAgents.set(id, updated);
    lastBridgeSync = updated.updatedAt;
    res.json({ ok: true, agent: updated });
  });

  app.get('/api/bridge/usage', (_req: Request, res: Response) => {
    res.json(formatUsageResponse());
  });

  app.post('/api/bridge/usage', checkBridgeAuth, (req: Request, res: Response) => {
    const body = req.body as Record<string, unknown>;
    if (Number.isFinite(Number(body.usedTokens))) {
      usageState.usedTokens = Math.max(0, Math.round(Number(body.usedTokens)));
    }
    if (Number.isFinite(Number(body.budgetTokens))) {
      usageState.budgetTokens = Math.max(1000, Math.round(Number(body.budgetTokens)));
    }
    if (Number.isFinite(Number(body.requestsToday))) {
      usageState.requestsToday = Math.max(0, Math.round(Number(body.requestsToday)));
    }
    if (Number.isFinite(Number(body.inputTokens))) {
      usageState.inputTokens = Math.max(0, Math.round(Number(body.inputTokens)));
    }
    if (Number.isFinite(Number(body.outputTokens))) {
      usageState.outputTokens = Math.max(0, Math.round(Number(body.outputTokens)));
    }
    if (typeof body.resetWindow === 'string' && body.resetWindow.trim()) {
      usageState.resetWindow = body.resetWindow.trim().slice(0, 80);
    }
    usageState.estimatedCostUsd = estimateCostUsd(
      usageState.inputTokens,
      usageState.outputTokens,
    );
    usageState.source = 'bridge';
    usageState.lastUpdated = new Date().toISOString();
    res.json(formatUsageResponse());
  });

  app.post('/api/claude/message', async (req: Request, res: Response) => {
    const body = req.body as Record<string, unknown>;
    const agentName =
      typeof body.agentName === 'string' ? body.agentName.trim().slice(0, 80) : 'Claude-Core';
    const agentRole =
      typeof body.agentRole === 'string' ? body.agentRole.trim().slice(0, 120) : 'Orchestrator';
    const prompt = typeof body.prompt === 'string' ? body.prompt.trim().slice(0, 4000) : '';
    const buildUrl = sanitizeHttpUrl(body.buildUrl);

    if (!prompt) {
      res.status(400).json({ error: 'Prompt is required.' });
      return;
    }

    const apiKey = process.env.ANTHROPIC_API_KEY;
    if (!apiKey) {
      // Graceful local simulation mode when ANTHROPIC_API_KEY is not configured
      const simulatedIn = Math.max(120, Math.round(prompt.length * 1.4));
      const simulatedOut = 180;
      usageState.inputTokens += simulatedIn;
      usageState.outputTokens += simulatedOut;
      usageState.usedTokens += simulatedIn + simulatedOut;
      usageState.requestsToday += 1;
      usageState.estimatedCostUsd = estimateCostUsd(
        usageState.inputTokens,
        usageState.outputTokens,
      );
      usageState.lastUpdated = new Date().toISOString();
      res.json({
        simulated: true,
        reply: `Acknowledged for ${agentName}. Queued "${prompt.slice(0, 64)}" locally. Add ANTHROPIC_API_KEY to your local .env file to execute directly with Claude.`,
        usage: formatUsageResponse(),
      });
      return;
    }

    try {
      const systemLines = [
        `You are the KŌYŌ sanctuary sub-agent "${agentName}" specializing in: ${agentRole}.`,
        buildUrl ? `Your current live build preview URL is: ${buildUrl}.` : '',
        'Reply concisely in 1-2 calm, actionable sentences confirming what you will do next.',
      ]
        .filter(Boolean)
        .join(' ');

      const apiRes = await fetch('https://api.anthropic.com/v1/messages', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-api-key': apiKey,
          'anthropic-version': '2023-06-01',
        },
        body: JSON.stringify({
          model: usageState.model,
          max_tokens: 280,
          system: systemLines,
          messages: [{ role: 'user', content: prompt }],
        }),
      });

      if (!apiRes.ok) {
        const errText = await apiRes.text();
        res.status(502).json({
          error: `Anthropic API returned ${apiRes.status}.`,
          details: errText.slice(0, 240),
        });
        return;
      }

      const data = (await apiRes.json()) as {
        content?: Array<{ type: string; text?: string }>;
        usage?: { input_tokens?: number; output_tokens?: number };
      };
      const reply =
        data.content?.find((c) => c.type === 'text')?.text?.trim() ||
        'Instruction received and queued.';
      const inTok = Number(data.usage?.input_tokens || 0);
      const outTok = Number(data.usage?.output_tokens || 0);

      usageState.inputTokens += inTok;
      usageState.outputTokens += outTok;
      usageState.usedTokens += inTok + outTok;
      usageState.requestsToday += 1;
      usageState.estimatedCostUsd = estimateCostUsd(
        usageState.inputTokens,
        usageState.outputTokens,
      );
      usageState.source = 'anthropic';
      usageState.lastUpdated = new Date().toISOString();

      res.json({
        simulated: false,
        reply,
        usage: formatUsageResponse(),
      });
    } catch {
      res.status(502).json({ error: 'Unable to reach Anthropic API from the server.' });
    }
  });

  app.get('/api/export-source', async (_req: Request, res: Response) => {
    try {
      const zip = new JSZip();
      const allowFiles = [
        'index.html',
        'package.json',
        'tsconfig.json',
        'vite.config.ts',
        'metadata.json',
        'server.ts',
        '.env.example',
        'README.md',
        'claude-bridge-example.mjs',
      ];
      for (const rel of allowFiles) {
        const abs = path.resolve(ROOT_DIR, rel);
        if (abs.startsWith(ROOT_DIR + path.sep) && fs.existsSync(abs)) {
          zip.file(rel, fs.readFileSync(abs));
        }
      }
      collectProjectFiles(zip, 'src');

      const buffer = await zip.generateAsync({
        type: 'nodebuffer',
        compression: 'DEFLATE',
        compressionOptions: { level: 6 },
      });

      res.setHeader('Content-Type', 'application/zip');
      res.setHeader('Content-Disposition', 'attachment; filename="koyo-agent-sanctuary.zip"');
      res.send(buffer);
    } catch {
      res.status(500).json({ error: 'Failed to package source archive.' });
    }
  });

  if (!isProd) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(ROOT_DIR, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req: Request, res: Response) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`KŌYŌ Sanctuary server running on http://localhost:${PORT}`);
  });
}

void startServer();
