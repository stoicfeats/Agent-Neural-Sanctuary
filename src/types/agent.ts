export type AgentStatus =
  | 'working'
  | 'needs_review'
  | 'blocked'
  | 'idle'
  | 'completed';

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
  progress: number;
  currentTask: string;
  buildUrl?: string;
  position: [number, number, number]; // x, baseOffsetY, z (y computed from terrain height)
  robeColor: string;
  facingAngle: number;
  subtasks: Subtask[];
  activity: ActivityEntry[];
}

export interface ClaudeUsageSnapshot {
  usedTokens: number;
  budgetTokens: number;
  remainingTokens: number;
  remainingPct: number;
  requestsToday: number;
  inputTokens: number;
  outputTokens: number;
  estimatedCostUsd: number;
  model: string;
  resetWindow: string;
  source: 'anthropic' | 'bridge' | 'estimated';
  connected: boolean;
  lastUpdated: string;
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
