import type { AgentStatus, LiveAgent } from '../src/types/agent';
import { clip } from './transcript';

const STATUSES: AgentStatus[] = ['working', 'needs_review', 'blocked', 'idle', 'completed'];
const EXPIRE_MS = 12 * 3_600_000;
const MAX_BRIDGE_AGENTS = 50;

const text = (v: unknown, max: number) => (typeof v === 'string' ? clip(v, max) : '');

/** Agents that other scripts report with POST /api/bridge/agents. Kept in memory only. */
export class BridgeAgents {
  private agents = new Map<string, LiveAgent & { updatedAt: string }>();

  upsert(body: Record<string, unknown>): LiveAgent | null {
    const id = text(body.id, 80);
    if (!id || id === 'claude-core') return null;
    if (!this.agents.has(id) && this.agents.size >= MAX_BRIDGE_AGENTS) return null;
    const status = STATUSES.find((s) => s === body.status) ?? 'working';
    const progress =
      typeof body.progress === 'number' && Number.isFinite(body.progress) ? body.progress : null;
    const agent = {
      id,
      parentId: text(body.parentId, 80) || 'claude-core',
      name: text(body.name, 80) || id,
      role: text(body.role, 120) || 'Reported by a script',
      status,
      attention:
        status === 'needs_review' || status === 'blocked'
          ? text(body.attention, 200) || undefined
          : undefined,
      progress: progress === null ? null : Math.max(0, Math.min(100, Math.round(progress))),
      currentTask: text(body.currentTask, 400) || 'No task reported.',
      buildUrl: text(body.buildUrl, 400) || undefined,
      kind: 'bridge' as const,
      subtasks: [],
      activity: [],
      updatedAt: new Date().toISOString(),
    };
    this.agents.set(id, agent);
    return agent;
  }

  remove(id: string): boolean {
    return this.agents.delete(id);
  }

  list(now = Date.now()): LiveAgent[] {
    for (const [id, agent] of this.agents) {
      if (now - Date.parse(agent.updatedAt) > EXPIRE_MS) this.agents.delete(id);
    }
    return [...this.agents.values()];
  }
}
