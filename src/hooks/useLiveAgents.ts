import { useCallback, useEffect, useRef, useState } from 'react';
import type { AgentNode, LiveAgent, LiveSnapshot, NeuralLinkDef } from '../types/agent';
import { placeInTown, type TownSpot } from '../utils/town';

const POLL_MS = 4000;

interface LiveOptions {
  enabled: boolean;
  /** Called for each agent that did something since the last refresh. */
  onActivity: (agent: LiveAgent) => void;
}

export interface LiveState {
  agents: AgentNode[];
  links: NeuralLinkDef[];
  snapshot: LiveSnapshot | null;
  error: string | null;
}

const EMPTY: LiveState = { agents: [], links: [], snapshot: null, error: null };

export function useLiveAgents({ enabled, onActivity }: LiveOptions) {
  const [state, setState] = useState<LiveState>(EMPTY);
  const spots = useRef(new Map<string, TownSpot>());
  const lastSeen = useRef(new Map<string, string>());

  const refresh = useCallback(async () => {
    try {
      const res = await fetch('/api/agents');
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const snapshot = (await res.json()) as LiveSnapshot;
      const { agents, links } = placeInTown(snapshot.agents, spots.current);
      setState({ agents, links, snapshot, error: null });

      const seen = new Map<string, string>();
      for (const agent of snapshot.agents) {
        const mark = `${agent.updatedAt ?? ''}|${agent.status}`;
        const before = lastSeen.current.get(agent.id);
        if (before !== undefined && before !== mark) onActivity(agent);
        seen.set(agent.id, mark);
      }
      lastSeen.current = seen;
    } catch {
      setState((prev) => ({
        ...prev,
        error: 'The KŌYŌ server is not answering. Start it again with npm start.',
      }));
    }
  }, [onActivity]);

  useEffect(() => {
    if (!enabled) return;
    let stopped = false;
    let timer = 0;
    const loop = async () => {
      await refresh();
      if (!stopped) timer = window.setTimeout(loop, POLL_MS);
    };
    void loop();
    return () => {
      stopped = true;
      window.clearTimeout(timer);
    };
  }, [enabled, refresh]);

  return { ...state, refresh };
}
