import type {
  AgentNode,
  AgentQueueFilter,
  AgentStatus,
  NeuralLinkDef,
  SpawnAgentInput,
  SpawnValidationResult,
  StatusMeta,
  Subtask,
  TokenUsage,
} from '../types/agent';

export const STATUS_META: Record<AgentStatus, StatusMeta> = {
  working: {
    id: 'working',
    label: 'Working',
    shortLabel: 'Working',
    color: '#2dd4bf',
    textColor: 'text-teal-300',
    ringBg: 'rgba(45, 212, 191, 0.16)',
    description: 'Executing tasks actively with steady neural flow.',
  },
  needs_review: {
    id: 'needs_review',
    label: 'Needs you',
    shortLabel: 'Needs you',
    color: '#f59e0b',
    textColor: 'text-amber-300',
    ringBg: 'rgba(245, 158, 11, 0.18)',
    description: 'Paused at a checkpoint waiting for your guidance.',
  },
  blocked: {
    id: 'blocked',
    label: 'Blocked',
    shortLabel: 'Blocked',
    color: '#ef4444',
    textColor: 'text-red-300',
    ringBg: 'rgba(239, 68, 68, 0.18)',
    description: 'Encountered a dependency conflict or error.',
  },
  idle: {
    id: 'idle',
    label: 'Idle',
    shortLabel: 'Idle',
    color: '#4ade80',
    textColor: 'text-emerald-300',
    ringBg: 'rgba(74, 222, 128, 0.16)',
    description: 'Calm and ready for the next instruction.',
  },
  completed: {
    id: 'completed',
    label: 'Completed',
    shortLabel: 'Done',
    color: '#4ade80',
    textColor: 'text-emerald-300',
    ringBg: 'rgba(74, 222, 128, 0.16)',
    description: 'All subtasks finished and approved.',
  },
};

export const ROBE_PALETTE = ['#3b5064', '#5c4654', '#3f5f56', '#694e3f', '#4e4866'];

export const STATUS_PRIORITY_ORDER: AgentStatus[] = [
  'needs_review',
  'blocked',
  'working',
  'idle',
  'completed',
];

export function formatTimeStamp(date: Date = new Date()): string {
  const hh = String(date.getHours()).padStart(2, '0');
  const mm = String(date.getMinutes()).padStart(2, '0');
  return `${hh}:${mm}`;
}

export function computeProgressFromSubtasks(subtasks: Subtask[]): number {
  if (subtasks.length === 0) return 0;
  const doneCount = subtasks.reduce((acc, task) => acc + (task.done ? 1 : 0), 0);
  return Math.round((doneCount / subtasks.length) * 100);
}

export function summarizeStatuses(agents: AgentNode[]): {
  working: number;
  needs_review: number;
  blocked: number;
  idle: number;
  completed: number;
  calmCount: number;
} {
  const counts = {
    working: 0,
    needs_review: 0,
    blocked: 0,
    idle: 0,
    completed: 0,
    calmCount: 0,
  };
  for (const agent of agents) {
    counts[agent.status] += 1;
  }
  counts.calmCount = counts.idle + counts.completed;
  return counts;
}

export function groupAgentsByPriority(agents: AgentNode[]): Array<{
  status: AgentStatus;
  label: string;
  agents: AgentNode[];
}> {
  const groups: Array<{ status: AgentStatus; label: string; agents: AgentNode[] }> = [];
  for (const status of STATUS_PRIORITY_ORDER) {
    const matching = agents.filter((a) => a.status === status);
    if (matching.length > 0) {
      groups.push({
        status,
        label: STATUS_META[status].label,
        agents: matching,
      });
    }
  }
  return groups;
}

export function sanitizeBuildUrl(rawUrl?: string): string | null {
  if (!rawUrl) return null;
  const trimmed = rawUrl.trim();
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
      return parsed.toString();
    }
    return null;
  } catch {
    return null;
  }
}

export function formatTokenCount(tokens: number): string {
  if (tokens >= 1_000_000) return `${(tokens / 1_000_000).toFixed(1)}M`;
  if (tokens >= 1_000) return `${Math.round(tokens / 100) / 10}k`;
  return String(Math.max(0, Math.round(tokens)));
}

export function summarizeUsage(usage: TokenUsage): {
  used: number;
  left: number | null;
  leftPct: number | null;
  color: string;
} {
  const used = usage.input + usage.output;
  if (!usage.budget) return { used, left: null, leftPct: null, color: '#86efac' };
  const left = Math.max(0, usage.budget - used);
  const leftPct = Math.round((left / usage.budget) * 100);
  const color = leftPct <= 20 ? '#ef4444' : leftPct <= 45 ? '#f59e0b' : '#4ade80';
  return { used, left, leftPct, color };
}

export function timeAgo(iso: string | undefined, now: number = Date.now()): string {
  const then = iso ? Date.parse(iso) : NaN;
  if (Number.isNaN(then)) return '';
  const minutes = Math.max(0, Math.floor((now - then) / 60_000));
  if (minutes < 1) return 'just now';
  if (minutes < 60) return `${minutes}m ago`;
  if (minutes < 1440) return `${Math.floor(minutes / 60)}h ago`;
  return `${Math.floor(minutes / 1440)}d ago`;
}

export function filterAgentsByQueueTab(agents: AgentNode[], filter: AgentQueueFilter): AgentNode[] {
  if (filter === 'all') return agents;
  if (filter === 'running') {
    return agents.filter((a) => a.status === 'working');
  }
  if (filter === 'waiting') {
    return agents.filter((a) => a.status === 'needs_review' || a.status === 'blocked');
  }
  return agents.filter((a) => a.status === 'idle' || a.status === 'completed');
}

export function getConnectedAgentIds(agentId: string | null, links: NeuralLinkDef[]): Set<string> {
  const connected = new Set<string>();
  if (!agentId) return connected;
  connected.add(agentId);
  for (const link of links) {
    if (link.fromId === agentId) connected.add(link.toId);
    if (link.toId === agentId) connected.add(link.fromId);
  }
  return connected;
}

export function slugifyAgentId(name: string): string {
  return (
    name
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '') || 'sub-agent'
  );
}

export function validateSpawnInput(
  input: SpawnAgentInput,
  existingAgents: AgentNode[],
): SpawnValidationResult {
  const errors: SpawnValidationResult['errors'] = {};
  const trimmedName = input.name.trim();
  if (!trimmedName) {
    errors.name = 'Agent name is required.';
  } else if (trimmedName.length < 2) {
    errors.name = 'Use at least 2 characters.';
  } else if (existingAgents.some((a) => a.name.toLowerCase() === trimmedName.toLowerCase())) {
    errors.name = 'An agent with this name already exists.';
  }

  if (!input.role.trim()) {
    errors.role = 'Role is required.';
  }

  if (!input.initialTask.trim()) {
    errors.initialTask = 'Initial task description is required.';
  }

  if (!existingAgents.some((a) => a.id === input.parentId)) {
    errors.parentId = 'Select a valid parent agent.';
  }

  if (input.buildUrl && input.buildUrl.trim() && !sanitizeBuildUrl(input.buildUrl)) {
    errors.buildUrl = 'Enter a valid http:// or https:// URL.';
  }

  return {
    valid: Object.keys(errors).length === 0,
    errors,
  };
}

const SPAWN_RING_CANDIDATES: Array<[number, number, string]> = [
  [-5.2, -9.2, 'Bamboo North Clearing'],
  [4.8, -9.6, 'Maple Ridge Bench'],
  [-12.8, 2.2, 'West Cedar Lantern Walk'],
  [12.8, -0.4, 'East Moss Terrace'],
  [-11.0, 10.6, 'Sakura Stream Edge'],
  [11.8, 8.8, 'Lower Garden Clearing'],
  [0.2, -11.4, 'Upper Shrine Grove'],
  [-0.8, 13.8, 'South Torii Approach'],
];

export function pickSpawnPosition(
  existingAgents: AgentNode[],
  indexSeed: number,
): { position: [number, number, number]; stationName: string; facingAngle: number } {
  for (let i = 0; i < SPAWN_RING_CANDIDATES.length; i++) {
    const [cx, cz, stationName] =
      SPAWN_RING_CANDIDATES[(indexSeed + i) % SPAWN_RING_CANDIDATES.length];
    const occupied = existingAgents.some((a) => {
      const dx = a.position[0] - cx;
      const dz = a.position[2] - cz;
      return dx * dx + dz * dz < 10.5;
    });
    if (!occupied) {
      return {
        position: [cx, 0, cz],
        stationName,
        facingAngle: Math.atan2(-cx, -cz),
      };
    }
  }
  const angle = (indexSeed * 1.17) % (Math.PI * 2);
  const radius = 13.5 + (indexSeed % 3) * 1.8;
  const x = Math.cos(angle) * radius;
  const z = Math.sin(angle) * radius;
  return {
    position: [Number(x.toFixed(1)), 0, Number(z.toFixed(1))],
    stationName: 'Outer Sanctuary Clearing',
    facingAngle: Math.atan2(-x, -z),
  };
}

export function generateSimulatedReply(agent: AgentNode, command: string): string {
  const lower = command.toLowerCase();
  if (lower.includes('approve') || lower.includes('ship') || lower.includes('done')) {
    return `Acknowledged. Finalizing deliverables at ${agent.stationName} and signaling parent node.`;
  }
  if (lower.includes('test') || lower.includes('bug') || lower.includes('fix')) {
    return `Running targeted checks on "${command.slice(0, 44)}" and isolating the failing edge case.`;
  }
  if (lower.includes('summarize') || lower.includes('distill') || lower.includes('note')) {
    return `Distilled key claims into 3 concise takeaways and linked references for review.`;
  }
  if (lower.includes('pause') || lower.includes('hold') || lower.includes('wait')) {
    return `Holding current context safely. Ready to resume on your signal.`;
  }
  return `Received instruction. Updating plan for ${agent.role.toLowerCase()} and pulsing progress to ${agent.parentId ?? 'the sanctuary'}.`;
}

export function stepSimulation(
  agents: AgentNode[],
  randomFn: () => number = Math.random,
  timestamp: string = formatTimeStamp(),
): { nextAgents: AgentNode[]; pulse?: { fromId: string; toId: string; color: string } } {
  const workingIndices: number[] = [];
  for (let i = 0; i < agents.length; i++) {
    if (agents[i].status === 'working' && !agents[i].isOrchestrator) {
      workingIndices.push(i);
    }
  }

  // Pick a random working agent to gently advance
  if (workingIndices.length === 0) {
    return { nextAgents: agents };
  }

  const pickIdx = workingIndices[Math.floor(randomFn() * workingIndices.length)];
  const target = agents[pickIdx];
  const bump = 4 + Math.floor(randomFn() * 7);
  const nextProgress = Math.min(100, (target.progress ?? 0) + bump);
  let nextStatus: AgentStatus = target.status;
  let logText = `Advanced active work to ${nextProgress}%.`;

  if (nextProgress >= 92 && randomFn() < 0.45) {
    nextStatus = 'needs_review';
    logText = `Reached ${nextProgress}% milestone — ready for your review.`;
  } else if (nextProgress >= 100) {
    nextStatus = 'completed';
    logText = 'Task completed and output verified.';
  }

  const nextSubtasks = target.subtasks.map((st, idx) => {
    const threshold = Math.round(((idx + 1) / Math.max(1, target.subtasks.length)) * 100);
    return nextProgress >= threshold ? { ...st, done: true } : st;
  });

  const nextAgents = agents.map((agent, idx) => {
    if (idx !== pickIdx) return agent;
    return {
      ...agent,
      progress: nextProgress,
      status: nextStatus,
      subtasks: nextSubtasks,
      activity: [
        ...agent.activity.slice(-11),
        {
          id: `sim-${Date.now()}-${Math.floor(randomFn() * 1000)}`,
          timestamp,
          kind: (nextStatus === 'needs_review' ? 'agent' : 'pulse') as 'agent' | 'pulse',
          text: logText,
        },
      ],
    };
  });

  const pulse = target.parentId
    ? {
        fromId: target.id,
        toId: target.parentId,
        color: STATUS_META[nextStatus].color,
      }
    : undefined;

  return { nextAgents, pulse };
}
