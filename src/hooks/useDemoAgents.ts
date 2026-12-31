import { useCallback, useEffect, useRef, useState } from 'react';
import type { ChimeKind } from '../audio/soundscape';
import { INITIAL_AGENTS, INITIAL_LINKS } from '../data/initialAgents';
import type { AgentNode, AgentStatus, NeuralLinkDef, SpawnAgentInput } from '../types/agent';
import {
  computeProgressFromSubtasks,
  formatTimeStamp,
  generateSimulatedReply,
  pickSpawnPosition,
  ROBE_PALETTE,
  sanitizeBuildUrl,
  slugifyAgentId,
  STATUS_META,
  stepSimulation,
} from '../utils/agentLogic';

interface DemoOptions {
  /** Advance the made-up agents on a timer. */
  running: boolean;
  firePulse: (fromId: string, toId: string, color?: string) => void;
  playChime: (kind: ChimeKind) => void;
  onSelect: (id: string) => void;
}

/** The interactive demo town. Everything here is simulated in the browser. */
export function useDemoAgents({ running, firePulse, playChime, onSelect }: DemoOptions) {
  const [agents, setAgents] = useState<AgentNode[]>(INITIAL_AGENTS);
  const [links, setLinks] = useState<NeuralLinkDef[]>(INITIAL_LINKS);
  const spawnCounterRef = useRef(0);

  // Live simulation interval advancing progress & emitting neural pulses
  useEffect(() => {
    if (!running) return;
    const id = window.setInterval(() => {
      setAgents((prev) => {
        const { nextAgents, pulse } = stepSimulation(prev);
        if (pulse) {
          firePulse(pulse.fromId, pulse.toId, pulse.color);
        }
        return nextAgents;
      });
    }, 4500);
    return () => window.clearInterval(id);
  }, [running, firePulse]);

  const handleChangeStatus = useCallback(
    (agentId: string, status: AgentStatus) => {
      setAgents((prev) =>
        prev.map((a) => {
          if (a.id !== agentId) return a;
          const nextProgress = status === 'completed' ? 100 : a.progress;
          if (a.parentId) {
            firePulse(a.id, a.parentId, STATUS_META[status].color);
          }
          return {
            ...a,
            status,
            progress: nextProgress,
            activity: [
              ...a.activity.slice(-11),
              {
                id: `st-${Date.now()}`,
                timestamp: formatTimeStamp(),
                kind: 'system',
                text: `Status updated to ${STATUS_META[status].label}.`,
              },
            ],
          };
        }),
      );
    },
    [firePulse],
  );

  const handleToggleSubtask = useCallback((agentId: string, subtaskId: string) => {
    setAgents((prev) =>
      prev.map((a) => {
        if (a.id !== agentId) return a;
        const subtasks = a.subtasks.map((st) =>
          st.id === subtaskId ? { ...st, done: !st.done } : st,
        );
        const progress = computeProgressFromSubtasks(subtasks);
        return { ...a, subtasks, progress };
      }),
    );
  }, []);

  const handleApprove = useCallback(
    (agentId: string) => {
      playChime('approve');
      setAgents((prev) =>
        prev.map((a) => {
          if (a.id !== agentId) return a;
          if (a.parentId) {
            firePulse(a.id, a.parentId, '#4ade80');
          }
          return {
            ...a,
            status: 'completed',
            progress: 100,
            subtasks: a.subtasks.map((st) => ({ ...st, done: true })),
            activity: [
              ...a.activity.slice(-11),
              {
                id: `ap-${Date.now()}`,
                timestamp: formatTimeStamp(),
                kind: 'user',
                text: 'Approved and marked completed.',
              },
            ],
          };
        }),
      );
    },
    [firePulse, playChime],
  );

  const handleRequestRevision = useCallback(
    (agentId: string) => {
      setAgents((prev) =>
        prev.map((a) => {
          if (a.id !== agentId) return a;
          if (a.parentId) {
            firePulse(a.parentId, a.id, '#f59e0b');
          }
          return {
            ...a,
            status: 'needs_review',
            progress: Math.min(a.progress ?? 0, 82),
            activity: [
              ...a.activity.slice(-11),
              {
                id: `rev-${Date.now()}`,
                timestamp: formatTimeStamp(),
                kind: 'user',
                text: 'Requested revision pass before completion.',
              },
            ],
          };
        }),
      );
    },
    [firePulse],
  );

  const handleTogglePause = useCallback((agentId: string) => {
    setAgents((prev) =>
      prev.map((a) => {
        if (a.id !== agentId) return a;
        const nextStatus: AgentStatus = a.status === 'idle' ? 'working' : 'idle';
        return {
          ...a,
          status: nextStatus,
          activity: [
            ...a.activity.slice(-11),
            {
              id: `ps-${Date.now()}`,
              timestamp: formatTimeStamp(),
              kind: 'system',
              text: nextStatus === 'idle' ? 'Paused gently.' : 'Resumed active execution.',
            },
          ],
        };
      }),
    );
  }, []);

  const handlePingParent = useCallback(
    (agentId: string) => {
      const target = agents.find((a) => a.id === agentId);
      if (!target || !target.parentId) return;
      playChime('pulse');
      firePulse(target.id, target.parentId, STATUS_META[target.status].color);
      setAgents((prev) =>
        prev.map((a) =>
          a.id !== agentId
            ? a
            : {
                ...a,
                activity: [
                  ...a.activity.slice(-11),
                  {
                    id: `pg-${Date.now()}`,
                    timestamp: formatTimeStamp(),
                    kind: 'pulse',
                    text: `Sent neural sync pulse to ${target.parentId}.`,
                  },
                ],
              },
        ),
      );
    },
    [agents, firePulse, playChime],
  );

  const handleUpdateBuildUrl = useCallback((agentId: string, url: string) => {
    const clean = url.trim() ? sanitizeBuildUrl(url.trim()) : null;
    setAgents((prev) =>
      prev.map((a) =>
        a.id !== agentId
          ? a
          : {
              ...a,
              buildUrl: clean ?? undefined,
              activity: [
                ...a.activity.slice(-11),
                {
                  id: `url-${Date.now()}`,
                  timestamp: formatTimeStamp(),
                  kind: 'system',
                  text: clean ? `Updated build link to ${clean}.` : 'Cleared build preview link.',
                },
              ],
            },
      ),
    );
  }, []);

  const handleSendCommand = useCallback(
    (agentId: string, command: string) => {
      playChime('pulse');
      const target = agents.find((a) => a.id === agentId);
      if (!target) return;

      if (target.parentId) {
        firePulse(target.parentId, target.id, '#2dd4bf');
      }

      const userEntryId = `u-${Date.now()}`;
      setAgents((prev) =>
        prev.map((a) => {
          if (a.id !== agentId) return a;
          const bumped = Math.min(100, (a.progress ?? 0) + 6);
          return {
            ...a,
            status: a.status === 'completed' ? 'working' : a.status,
            progress: bumped,
            currentTask: command,
            activity: [
              ...a.activity.slice(-10),
              {
                id: userEntryId,
                timestamp: formatTimeStamp(),
                kind: 'user',
                text: command,
              },
            ],
          };
        }),
      );

      window.setTimeout(() => {
        const reply = generateSimulatedReply(target, command);
        setAgents((prev) =>
          prev.map((a) =>
            a.id !== agentId
              ? a
              : {
                  ...a,
                  activity: [
                    ...a.activity.slice(-10),
                    {
                      id: `r-${Date.now()}`,
                      timestamp: formatTimeStamp(),
                      kind: 'agent',
                      text: reply,
                    },
                  ],
                },
          ),
        );
      }, 500);
    },
    [agents, firePulse, playChime],
  );

  const handleSpawnAgent = useCallback(
    (input: SpawnAgentInput) => {
      spawnCounterRef.current += 1;
      const id = `${slugifyAgentId(input.name)}-${spawnCounterRef.current}`;
      const spot = pickSpawnPosition(agents, spawnCounterRef.current);
      const safeUrl = sanitizeBuildUrl(input.buildUrl);
      const newAgent: AgentNode = {
        id,
        name: input.name.trim(),
        role: input.role.trim(),
        stationName: spot.stationName,
        parentId: input.parentId,
        status: 'working',
        progress: 12,
        currentTask: input.initialTask.trim(),
        buildUrl: safeUrl ?? undefined,
        position: spot.position,
        robeColor: ROBE_PALETTE[spawnCounterRef.current % ROBE_PALETTE.length],
        facingAngle: spot.facingAngle,
        subtasks: [
          { id: `${id}-s1`, label: 'Initialize workspace context', done: true },
          { id: `${id}-s2`, label: input.initialTask.trim(), done: false },
          { id: `${id}-s3`, label: 'Report verified summary to parent', done: false },
        ],
        activity: [
          {
            id: `${id}-a1`,
            timestamp: formatTimeStamp(),
            kind: 'system',
            text: `Spawned at ${spot.stationName} and linked to ${input.parentId}.`,
          },
        ],
      };
      const newLink: NeuralLinkDef = {
        id: `link-${input.parentId}-${id}`,
        fromId: input.parentId,
        toId: id,
        kind: 'hierarchy',
        label: 'Delegated',
      };
      setAgents((prev) => [...prev, newAgent]);
      setLinks((prev) => [...prev, newLink]);
      playChime('spawn');
      window.setTimeout(() => {
        onSelect(id);
        firePulse(input.parentId, id, '#2dd4bf');
      }, 60);
    },
    [agents, firePulse, onSelect, playChime],
  );

  return {
    agents,
    links,
    handleChangeStatus,
    handleToggleSubtask,
    handleApprove,
    handleRequestRevision,
    handleTogglePause,
    handlePingParent,
    handleUpdateBuildUrl,
    handleSendCommand,
    handleSpawnAgent,
  };
}
