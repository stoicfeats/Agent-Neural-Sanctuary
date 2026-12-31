import type { AgentNode, AgentStatus, LiveAgent, NeuralLinkDef } from '../types/agent';
import { INITIAL_AGENTS } from '../data/initialAgents';
import { pickSpawnPosition, ROBE_PALETTE, summarizeStatuses } from './agentLogic';

export type TownSpot = Pick<AgentNode, 'position' | 'stationName' | 'facingAngle' | 'robeColor'>;

export const HUB_ID = 'claude-core';

const HUB = INITIAL_AGENTS[0];
/** The six pavilions, used before the open clearings around the town. */
const PAVILIONS = INITIAL_AGENTS.slice(1);

function freeSpot(taken: TownSpot[], seed: number): TownSpot {
  const pavilion = PAVILIONS.find((p) => !taken.some((t) => t.position === p.position));
  if (pavilion) {
    const { position, stationName, facingAngle, robeColor } = pavilion;
    return { position, stationName, facingAngle, robeColor };
  }
  const spot = pickSpawnPosition(
    [HUB, ...PAVILIONS, ...taken.map((t) => ({ ...HUB, ...t }))],
    seed,
  );
  return { ...spot, robeColor: ROBE_PALETTE[seed % ROBE_PALETTE.length] };
}

function hubStatus(counts: ReturnType<typeof summarizeStatuses>): AgentStatus {
  if (counts.needs_review) return 'needs_review';
  if (counts.blocked) return 'blocked';
  return counts.working ? 'working' : 'idle';
}

/**
 * Gives every live agent a place in the town. `spots` is kept between calls so
 * an agent stays where it is for as long as it is listed.
 */
export function placeInTown(
  live: LiveAgent[],
  spots: Map<string, TownSpot>,
): { agents: AgentNode[]; links: NeuralLinkDef[] } {
  const ids = new Set(live.map((a) => a.id));
  for (const id of spots.keys()) if (!ids.has(id)) spots.delete(id);

  const placed: AgentNode[] = live.map((agent) => {
    let spot = spots.get(agent.id);
    if (!spot) {
      spot = freeSpot([...spots.values()], spots.size);
      spots.set(agent.id, spot);
    }
    const parentId = agent.parentId && ids.has(agent.parentId) ? agent.parentId : HUB_ID;
    return { ...agent, ...spot, parentId };
  });

  const counts = summarizeStatuses(placed);
  const attention = counts.needs_review + counts.blocked;
  const hub: AgentNode = {
    ...HUB,
    role: 'This computer',
    status: hubStatus(counts),
    progress: null,
    buildUrl: undefined,
    currentTask: placed.length
      ? `${counts.working} working, ${attention} need${attention === 1 ? 's' : ''} you, ${counts.calmCount} idle or finished.`
      : 'No Claude Code sessions in the last day.',
    subtasks: [],
    activity: [],
  };
  const links = placed.map((agent) => ({
    id: `link-${agent.parentId}-${agent.id}`,
    fromId: agent.parentId ?? HUB_ID,
    toId: agent.id,
    kind: 'hierarchy' as const,
    label: agent.kind === 'subagent' ? 'Subagent' : 'Session',
  }));
  return { agents: [hub, ...placed], links };
}
