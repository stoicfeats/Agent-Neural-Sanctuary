import { execFile } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { AgentStatus, LiveAgent, LiveSnapshot } from '../src/types/agent';
import { clip, localDay, TranscriptCache, type TranscriptSummary } from './transcript';

/** One entry of `claude agents --json --all`, the supported way to read session state. */
export interface CliSession {
  cwd: string;
  kind: string;
  startedAt?: number;
  id?: string;
  state?: string;
  pid?: number;
  status?: string;
  waitingFor?: string;
  sessionId?: string;
  name?: string;
}

export interface SourceOptions {
  configDir: string;
  recentHours: number;
  dailyBudget: number | null;
  listSessions: () => Promise<CliSession[]>;
}

const MAX_AGENTS = 14;
const SUBAGENT_ACTIVE_MS = 10 * 60_000;

export function defaultConfigDir(): string {
  return process.env.CLAUDE_CONFIG_DIR || path.join(os.homedir(), '.claude');
}

export function listCliSessions(
  bin = process.env.KOYO_CLAUDE_BIN || 'claude',
): Promise<CliSession[]> {
  return new Promise((resolve, reject) => {
    execFile(
      bin,
      ['agents', '--json', '--all'],
      // On Windows `claude` can be a .cmd shim, which only a shell can start.
      { timeout: 15_000, maxBuffer: 8 << 20, shell: process.platform === 'win32' },
      (error, stdout) => {
        if (error) {
          const missing = (error as NodeJS.ErrnoException).code === 'ENOENT';
          reject(
            new Error(
              missing
                ? 'The claude command was not found. Install Claude Code, or set KOYO_CLAUDE_BIN in .env.'
                : 'Could not list sessions with `claude agents --json`. Try `claude update`.',
            ),
          );
          return;
        }
        try {
          const parsed: unknown = JSON.parse(stdout);
          if (!Array.isArray(parsed)) throw new Error('not a list');
          resolve(parsed as CliSession[]);
        } catch {
          reject(
            new Error('`claude agents --json` returned something unexpected. Try `claude update`.'),
          );
        }
      },
    );
  });
}

export function sessionStatus(
  session: CliSession,
  error?: string,
): { status: AgentStatus; attention?: string } {
  if (session.status === 'waiting') {
    return { status: 'needs_review', attention: describeWait(session.waitingFor) };
  }
  if (session.state === 'blocked') {
    return { status: 'needs_review', attention: error ?? describeWait(session.waitingFor) };
  }
  if (session.state === 'failed') {
    return { status: 'blocked', attention: error ?? 'This session ended with an error.' };
  }
  if (session.status === 'busy' || session.state === 'working') return { status: 'working' };
  if (error && session.state !== 'stopped') return { status: 'blocked', attention: error };
  if (session.state === 'done' || session.state === 'stopped') return { status: 'completed' };
  return { status: 'idle' };
}

function describeWait(waitingFor?: string): string {
  switch (waitingFor) {
    case 'permission prompt':
      return 'Waiting for you to approve an action.';
    case 'input needed':
      return 'Asked you a question.';
    case 'sandbox request':
      return 'Waiting for you to allow access outside its sandbox.';
    case undefined:
      return 'Waiting for you.';
    default:
      return `Waiting for you: ${clip(waitingFor, 80)}.`;
  }
}

function shellQuote(value: string): string {
  return /^[\w@%+=:,./~-]+$/.test(value) ? value : `'${value.replace(/'/g, `'\\''`)}'`;
}

function projectName(cwd?: string): string {
  return cwd ? path.basename(cwd) || cwd : 'Unknown folder';
}

interface TranscriptFile {
  file: string;
  mtime: number;
}

async function findTranscripts(configDir: string): Promise<Map<string, TranscriptFile>> {
  const found = new Map<string, TranscriptFile>();
  const root = path.join(configDir, 'projects');
  const projects = await fs.promises.readdir(root, { withFileTypes: true }).catch(() => []);
  await Promise.all(
    projects
      .filter((p) => p.isDirectory())
      .map(async (project) => {
        const dir = path.join(root, project.name);
        for (const name of await fs.promises.readdir(dir).catch(() => [])) {
          const id = /^([0-9a-f-]{36})\.jsonl$/.exec(name)?.[1];
          if (!id) continue;
          const file = path.join(dir, name);
          const stat = await fs.promises.stat(file).catch(() => null);
          if (stat && stat.mtimeMs > (found.get(id)?.mtime ?? 0))
            found.set(id, { file, mtime: stat.mtimeMs });
        }
      }),
  );
  return found;
}

async function findSubagents(transcript: string): Promise<TranscriptFile[]> {
  const dir = path.join(transcript.replace(/\.jsonl$/, ''), 'subagents');
  const names = await fs.promises.readdir(dir).catch(() => []);
  const files = await Promise.all(
    names
      .filter((n) => /^agent-.+\.jsonl$/.test(n))
      .map(async (n) => {
        const file = path.join(dir, n);
        const stat = await fs.promises.stat(file).catch(() => null);
        return { file, mtime: stat?.mtimeMs ?? 0 };
      }),
  );
  return files.sort((a, b) => b.mtime - a.mtime);
}

function toAgent(
  id: string,
  parentId: string | null,
  status: { status: AgentStatus; attention?: string },
  t: TranscriptSummary | undefined,
  extra: Partial<LiveAgent>,
): LiveAgent {
  const tasks = t?.tasks ?? [];
  return {
    id,
    parentId,
    name: 'Session',
    role: '',
    currentTask: t?.lastPrompt ?? 'No prompt yet.',
    ...status,
    progress: tasks.length
      ? Math.round((tasks.filter((x) => x.done).length / tasks.length) * 100)
      : null,
    latest: t?.lastText,
    model: t?.model,
    branch: t?.branch,
    updatedAt: t?.lastAt,
    subtasks: tasks.map((x) => ({ ...x })),
    activity: (t?.events ?? []).map((e, i) => ({
      id: `${id}-${i}-${e.at}`,
      timestamp: e.at,
      kind: e.kind,
      text: e.text,
    })),
    ...extra,
  };
}

const URGENCY: Record<AgentStatus, number> = {
  needs_review: 0,
  blocked: 1,
  working: 2,
  idle: 3,
  completed: 4,
};

export function byUrgency(a: LiveAgent, b: LiveAgent): number {
  return (
    URGENCY[a.status] - URGENCY[b.status] || (b.updatedAt ?? '').localeCompare(a.updatedAt ?? '')
  );
}

export function createSessionSource(options: SourceOptions) {
  const cache = new TranscriptCache();
  let lastGood: CliSession[] = [];

  return async function snapshot(now = Date.now()): Promise<LiveSnapshot> {
    let warning: string | undefined;
    const [sessions, transcripts] = await Promise.all([
      options.listSessions().then(
        (list) => (lastGood = list),
        (error: Error) => {
          warning = error.message;
          return lastGood;
        },
      ),
      findTranscripts(options.configDir),
    ]);
    const recentMs = options.recentHours * 3_600_000;
    const cutoff = now - recentMs;
    const midnight = new Date(now).setHours(0, 0, 0, 0);
    const used = new Set<string>();
    const read = async (file?: string) => {
      if (!file) return undefined;
      used.add(file);
      return cache.read(file).catch(() => undefined);
    };

    const agents: LiveAgent[] = [];
    const listed = new Set<string>();

    for (const session of sessions) {
      if (session.sessionId) listed.add(session.sessionId);
      const found = session.sessionId ? transcripts.get(session.sessionId) : undefined;
      const finished = !session.pid && ['done', 'stopped', 'failed'].includes(session.state ?? '');
      if (finished && (found?.mtime ?? session.startedAt ?? 0) < cutoff) continue;

      const t = await read(found?.file);
      const id = session.sessionId ?? session.id ?? `pid-${session.pid}`;
      const status = sessionStatus(session, t?.error);
      const background = session.kind === 'background';
      agents.push(
        toAgent(id, 'claude-core', status, t, {
          name: clip(session.name ?? t?.title ?? projectName(session.cwd), 48),
          role: projectName(session.cwd),
          cwd: session.cwd,
          kind: background ? 'background' : 'interactive',
          updatedAt:
            t?.lastAt ??
            (session.startedAt ? new Date(session.startedAt).toISOString() : undefined),
          command: background && session.id ? `claude attach ${shellQuote(session.id)}` : undefined,
        }),
      );

      if (status.status !== 'working' || !found) continue;
      for (const sub of await findSubagents(found.file)) {
        if (sub.mtime < now - SUBAGENT_ACTIVE_MS) break;
        const st = await read(sub.file);
        if (!st || st.turnEnded) continue;
        const meta = await fs.promises
          .readFile(sub.file.replace(/\.jsonl$/, '.meta.json'), 'utf8')
          .then((raw) => JSON.parse(raw) as { agentType?: string; description?: string })
          .catch(() => ({}) as { agentType?: string; description?: string });
        agents.push(
          toAgent(path.basename(sub.file, '.jsonl'), id, { status: 'working' }, st, {
            name: clip(meta.description ?? meta.agentType ?? 'Subagent', 48),
            role: `${meta.agentType ?? 'Subagent'} · ${projectName(session.cwd)}`,
            cwd: session.cwd,
            kind: 'subagent',
          }),
        );
      }
    }

    // Sessions whose process has gone, newest first.
    const closed = [...transcripts]
      .filter(([id, f]) => !listed.has(id) && f.mtime >= cutoff)
      .sort((a, b) => b[1].mtime - a[1].mtime)
      .slice(0, Math.max(0, MAX_AGENTS - agents.length));
    for (const [id, found] of closed) {
      const t = await read(found.file);
      if (!t?.firstPrompt) continue;
      const cd = t.cwd ? `cd ${shellQuote(t.cwd)} && ` : '';
      agents.push(
        toAgent(id, 'claude-core', { status: 'completed' }, t, {
          name: clip(t.title ?? t.firstPrompt, 48),
          role: projectName(t.cwd),
          cwd: t.cwd,
          kind: 'closed',
          command: `${cd}claude --resume ${id}`,
        }),
      );
    }

    // Tokens cover every session touched today, including ones not shown.
    const today = localDay(new Date(now));
    const usage = { input: 0, output: 0, cacheRead: 0 };
    for (const found of transcripts.values()) {
      if (found.mtime < midnight) continue;
      const files = [
        found.file,
        ...(await findSubagents(found.file)).filter((f) => f.mtime >= midnight).map((f) => f.file),
      ];
      for (const file of files) {
        const day = (await read(file))?.tokensByDay[today];
        if (!day) continue;
        usage.input += day.input;
        usage.output += day.output;
        usage.cacheRead += day.cacheRead;
      }
    }
    cache.keepOnly(used);

    agents.sort(byUrgency);
    return {
      agents: agents.slice(0, MAX_AGENTS),
      hidden: Math.max(0, agents.length - MAX_AGENTS),
      usage: { ...usage, budget: options.dailyBudget },
      warning,
      updatedAt: new Date(now).toISOString(),
    };
  };
}
