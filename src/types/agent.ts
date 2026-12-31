export type AgentStatus = 'working' | 'needs_review' | 'blocked' | 'idle' | 'completed';

export type LeavesDensity = 'calm' | 'breeze' | 'lush';

export type AgentQueueFilter = 'all' | 'running' | 'waiting' | 'done';

export interface Subtask {
  id: string;
  label: string;
  done: boolean;
}

export interface ActivityEntry {
  id: string;
  timestamp: string;
  kind: 'system' | 'user' | 'agent' | 'pulse';
  text: string;
}

export interface AgentNode {
  id: string;
  name: string;
  role: string;
  stationName: string;
  isOrchestrator?: boolean;
  parentId: string | null;
  status: AgentStatus;
  /** Share of the task list that is done, or null when there is no task list. */
  progress: number | null;
  currentTask: string;
  buildUrl?: string;
  position: [number, number, number]; // x, baseOffsetY, z (y computed from terrain height)
  robeColor: string;
  facingAngle: number;
  subtasks: Subtask[];
  activity: ActivityEntry[];
  /** Why this agent needs the user. */
  attention?: string;
  /** The last thing the agent said. */
  latest?: string;
  kind?: 'interactive' | 'background' | 'closed' | 'subagent' | 'bridge';
  cwd?: string;
  branch?: string;
  model?: string;
  updatedAt?: string;
  /** Terminal command that opens this session. */
  command?: string;
}

export interface TokenUsage {
  input: number;
  output: number;
  cacheRead: number;
  /** Daily budget the user chose, or null when none is set. */
  budget: number | null;
}

/** An agent as the server reports it, before it gets a place in the town. */
export type LiveAgent = Omit<
  AgentNode,
  'stationName' | 'position' | 'robeColor' | 'facingAngle' | 'isOrchestrator'
>;

export interface LiveSnapshot {
  agents: LiveAgent[];
  hidden: number;
  usage: TokenUsage;
  warning?: string;
  updatedAt: string;
}

export interface NeuralLinkDef {
  id: string;
  fromId: string;
  toId: string;
  kind: 'hierarchy' | 'collaboration';
  label: string;
}

export interface StatusMeta {
  id: AgentStatus;
  label: string;
  shortLabel: string;
  color: string;
  textColor: string;
  ringBg: string;
  description: string;
}

export interface SpawnAgentInput {
  name: string;
  role: string;
  parentId: string;
  initialTask: string;
  buildUrl?: string;
}

export interface SpawnValidationResult {
  valid: boolean;
  errors: Partial<Record<keyof SpawnAgentInput, string>>;
}

export interface PulseRequest {
  id: number;
  fromId: string;
  toId: string;
  color?: string;
}
