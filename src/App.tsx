import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  DEFAULT_CLAUDE_USAGE,
  INITIAL_AGENTS,
  INITIAL_LINKS,
} from './data/initialAgents';
import type {
  AgentNode,
  AgentStatus,
  ClaudeUsageSnapshot,
  LeavesDensity,
  NeuralLinkDef,
  PulseRequest,
  SpawnAgentInput,
} from './types/agent';
import {
  computeProgressFromSubtasks,
  formatTimeStamp,
  generateSimulatedReply,
  pickSpawnPosition,
  sanitizeBuildUrl,
  slugifyAgentId,
  STATUS_META,
  stepSimulation,
  summarizeStatuses,
} from './utils/agentLogic';
import { SanctuaryCanvas } from './scene/SanctuaryCanvas';
import { TopBar } from './components/TopBar';
import { AgentSidebar } from './components/AgentSidebar';
import { AgentInspector } from './components/AgentInspector';
import { SpawnAgentModal } from './components/SpawnAgentModal';
import { SubAgentsOverviewModal } from './components/SubAgentsOverviewModal';
import { ConnectExportModal } from './components/ConnectExportModal';
import { KoyoSoundscape } from './audio/soundscape';

const ROBE_PALETTE = ['#3b5064', '#5c4654', '#3f5f56', '#694e3f', '#4e4866'];
const LEAVES_ORDER: LeavesDensity[] = ['calm', 'breeze', 'lush'];

interface BridgeAgentPayload {
  id: string;
  name?: string;
  role?: string;
  parentId?: string | null;
  status?: AgentStatus;
  progress?: number;
  currentTask?: string;
  buildUrl?: string;
}

export default function App() {
  const [agents, setAgents] = useState<AgentNode[]>(INITIAL_AGENTS);
  const [links, setLinks] = useState<NeuralLinkDef[]>(INITIAL_LINKS);
  const [selectedAgentId, setSelectedAgentId] = useState<string | null>(null);
  const [hoveredAgentId, setHoveredAgentId] = useState<string | null>(null);
  const [neuralView, setNeuralView] = useState(true);
  const [leavesDensity, setLeavesDensity] = useState<LeavesDensity>('breeze');
  const [liveSim, setLiveSim] = useState(true);
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [spawnOpen, setSpawnOpen] = useState(false);
  const [subAgentsOverviewOpen, setSubAgentsOverviewOpen] = useState(false);
  const [connectOpen, setConnectOpen] = useState(false);
  const [prefillCommand, setPrefillCommand] = useState<string | null>(null);
  const [focusResetNonce, setFocusResetNonce] = useState(0);
  const [pulseRequest, setPulseRequest] = useState<PulseRequest | null>(null);

  // Real Claude bridge & usage state
  const [claudeUsage, setClaudeUsage] = useState<ClaudeUsageSnapshot>(DEFAULT_CLAUDE_USAGE);
  const [bridgeMode, setBridgeMode] = useState<'live' | 'local-demo'>('local-demo');
  const [lastSync, setLastSync] = useState<string | null>(null);
  const [syncedAgentCount, setSyncedAgentCount] = useState(0);

  // Audio state
  const soundscapeRef = useRef<KoyoSoundscape | null>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [volume, setVolume] = useState(0.45);
  const [muteSfx, setMuteSfx] = useState(false);

  const pulseCounterRef = useRef(1);
  const spawnCounterRef = useRef(0);

  const getSoundscape = useCallback(() => {
    if (!soundscapeRef.current) {
      soundscapeRef.current = new KoyoSoundscape();
    }
    return soundscapeRef.current;
  }, []);

  useEffect(() => {
    return () => {
      soundscapeRef.current?.dispose();
      soundscapeRef.current = null;
    };
  }, []);

  const firePulse = useCallback((fromId: string, toId: string, color?: string) => {
    pulseCounterRef.current += 1;
    setPulseRequest({ id: pulseCounterRef.current, fromId, toId, color });
  }, []);

  // Poll backend bridge status & live Claude agent updates
  const refreshBridge = useCallback(async () => {
    try {
      const [statusRes, agentsRes] = await Promise.all([
        fetch('/api/bridge/status'),
        fetch('/api/bridge/agents'),
      ]);
      if (statusRes.ok) {
        const data = (await statusRes.json()) as {
          connected?: boolean;
          usage?: ClaudeUsageSnapshot;
          lastSync?: string | null;
          syncedAgentCount?: number;
        };
        setBridgeMode(data.connected ? 'live' : 'local-demo');
        if (data.usage) {
          setClaudeUsage(data.usage);
        }
        if (typeof data.lastSync === 'string' || data.lastSync === null) {
          setLastSync(data.lastSync);
        }
        if (typeof data.syncedAgentCount === 'number') {
          setSyncedAgentCount(data.syncedAgentCount);
        }
      }
      if (agentsRes.ok) {
        const data = (await agentsRes.json()) as { agents?: BridgeAgentPayload[] };
        const incoming = Array.isArray(data.agents) ? data.agents : [];
        if (incoming.length > 0) {
          const addedLinks: NeuralLinkDef[] = [];
          setAgents((prev) => {
            const next = [...prev];
            for (const item of incoming) {
              if (!item || typeof item.id !== 'string') continue;
              const safeUrl = sanitizeBuildUrl(item.buildUrl);
              const idx = next.findIndex((a) => a.id === item.id);
              if (idx >= 0) {
                const existing = next[idx];
                next[idx] = {
                  ...existing,
                  name: item.name?.trim() || existing.name,
                  role: item.role?.trim() || existing.role,
                  status: item.status ?? existing.status,
                  progress:
                    typeof item.progress === 'number'
                      ? Math.max(0, Math.min(100, Math.round(item.progress)))
                      : existing.progress,
                  currentTask: item.currentTask?.trim() || existing.currentTask,
                  buildUrl: safeUrl ?? existing.buildUrl,
                };
              } else {
                spawnCounterRef.current += 1;
                const spot = pickSpawnPosition(next, spawnCounterRef.current);
                const parentId = item.parentId ?? 'claude-core';
                next.push({
                  id: item.id,
                  name: item.name?.trim() || item.id,
                  role: item.role?.trim() || 'Connected Claude Sub-Agent',
                  stationName: spot.stationName,
                  parentId,
                  status: item.status ?? 'working',
                  progress:
                    typeof item.progress === 'number'
                      ? Math.max(0, Math.min(100, Math.round(item.progress)))
                      : 15,
                  currentTask: item.currentTask?.trim() || 'Synced via local bridge.',
                  buildUrl: safeUrl ?? undefined,
                  position: spot.position,
                  robeColor: ROBE_PALETTE[spawnCounterRef.current % ROBE_PALETTE.length],
                  facingAngle: spot.facingAngle,
                  subtasks: [
                    { id: `${item.id}-s1`, label: 'Connected to KŌYŌ bridge', done: true },
                    {
                      id: `${item.id}-s2`,
                      label: item.currentTask?.trim() || 'Execute assigned task',
                      done: false,
                    },
                  ],
                  activity: [
                    {
                      id: `${item.id}-sync`,
                      timestamp: formatTimeStamp(),
                      kind: 'system',
                      text: 'Synced live from local Claude bridge.',
                    },
                  ],
                });
                addedLinks.push({
                  id: `link-${parentId}-${item.id}`,
                  fromId: parentId,
                  toId: item.id,
                  kind: 'hierarchy',
                  label: 'Synced',
                });
              }
            }
            return next;
          });
          if (addedLinks.length > 0) {
            setLinks((prev) => {
              const seen = new Set(prev.map((l) => l.id));
              return [...prev, ...addedLinks.filter((l) => !seen.has(l.id))];
            });
          }
        }
      }
    } catch {
      // Static preview or bridge offline; keep local sanctuary active
    }
  }, []);

  useEffect(() => {
    void refreshBridge();
    const id = window.setInterval(() => {
      void refreshBridge();
    }, 12000);
    return () => window.clearInterval(id);
  }, [refreshBridge]);

  // ESC returns to Overview or closes active modal
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (connectOpen) {
          setConnectOpen(false);
        } else if (subAgentsOverviewOpen) {
          setSubAgentsOverviewOpen(false);
        } else if (spawnOpen) {
          setSpawnOpen(false);
        } else if (selectedAgentId) {
          setSelectedAgentId(null);
          setFocusResetNonce((n) => n + 1);
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [connectOpen, subAgentsOverviewOpen, spawnOpen, selectedAgentId]);

  // Live simulation interval advancing progress & emitting neural pulses
  useEffect(() => {
    if (!liveSim) return;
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
  }, [liveSim, firePulse]);

  const counts = useMemo(() => summarizeStatuses(agents), [agents]);

  const selectedAgent = useMemo(
    () => agents.find((a) => a.id === selectedAgentId) ?? null,
    [agents, selectedAgentId],
  );

  const parentAgentName = useMemo(() => {
    if (!selectedAgent?.parentId) return null;
    return agents.find((a) => a.id === selectedAgent.parentId)?.name ?? null;
  }, [agents, selectedAgent]);

  const handleSelectAgent = useCallback(
    (id: string | null) => {
      setSelectedAgentId(id);
      if (id) {
        getSoundscape().playChime('select');
      }
    },
    [getSoundscape],
  );

  const handleOverview = useCallback(() => {
    setSelectedAgentId(null);
    setFocusResetNonce((n) => n + 1);
  }, []);

  const handleSelectByStatus = useCallback(
    (status: AgentStatus | 'calm') => {
      const match = agents.find((a) =>
        status === 'calm'
          ? a.status === 'idle' || a.status === 'completed'
          : a.status === status,
      );
      if (match) {
        handleSelectAgent(match.id);
      }
    },
    [agents, handleSelectAgent],
  );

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
      getSoundscape().playChime('approve');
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
    [firePulse, getSoundscape],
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
            progress: Math.min(a.progress, 82),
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
      getSoundscape().playChime('pulse');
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
    [agents, firePulse, getSoundscape],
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
                  text: clean
                    ? `Updated build link to ${clean}.`
                    : 'Cleared build preview link.',
                },
              ],
            },
      ),
    );
  }, []);

  const handleSuggestEdit = useCallback(
    (agentId: string) => {
      const target = agents.find((a) => a.id === agentId);
      if (!target) return;
      const safeUrl = sanitizeBuildUrl(target.buildUrl);
      setSelectedAgentId(agentId);
      setPrefillCommand(
        safeUrl
          ? `Edit build at ${safeUrl}: `
          : `Suggest edits for ${target.name}: `,
      );
      getSoundscape().playChime('select');
    },
    [agents, getSoundscape],
  );

  const handleSendCommand = useCallback(
    (agentId: string, command: string) => {
      getSoundscape().playChime('pulse');
      const target = agents.find((a) => a.id === agentId);
      if (!target) return;

      if (target.parentId) {
        firePulse(target.parentId, target.id, '#2dd4bf');
      }

      const userEntryId = `u-${Date.now()}`;
      setAgents((prev) =>
        prev.map((a) => {
          if (a.id !== agentId) return a;
          const bumped = Math.min(100, a.progress + 6);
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

      void (async () => {
        try {
          const res = await fetch('/api/claude/message', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              agentId: target.id,
              agentName: target.name,
              role: target.role,
              buildUrl: target.buildUrl,
              message: command,
            }),
          });
          if (res.ok) {
            const data = (await res.json()) as {
              reply?: string;
              simulated?: boolean;
              usage?: ClaudeUsageSnapshot;
            };
            if (data.usage) {
              setClaudeUsage(data.usage);
            }
            if (typeof data.simulated === 'boolean') {
              setBridgeMode(data.simulated ? 'local-demo' : 'live');
            }
            const replyText =
              data.reply && data.reply.trim()
                ? data.reply.trim()
                : generateSimulatedReply(target, command);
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
                          text: replyText,
                        },
                      ],
                    },
              ),
            );
            return;
          }
        } catch {
          // Fall back cleanly to simulated local reply when server route is unavailable
        }

        const fallbackReply = generateSimulatedReply(target, command);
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
                      text: fallbackReply,
                    },
                  ],
                },
          ),
        );
      })();
    },
    [agents, firePulse, getSoundscape],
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
      getSoundscape().playChime('spawn');
      window.setTimeout(() => {
        setSelectedAgentId(id);
        firePulse(input.parentId, id, '#2dd4bf');
      }, 60);
    },
    [agents, firePulse, getSoundscape],
  );

  const handleTogglePlay = useCallback(() => {
    const playing = getSoundscape().togglePlay();
    setIsPlaying(playing);
  }, [getSoundscape]);

  const handleVolumeChange = useCallback(
    (v: number) => {
      setVolume(v);
      getSoundscape().setVolume(v);
    },
    [getSoundscape],
  );

  const handleToggleMuteSfx = useCallback(() => {
    setMuteSfx((prev) => {
      const next = !prev;
      getSoundscape().setMuteSfx(next);
      return next;
    });
  }, [getSoundscape]);

  const handleCycleLeaves = useCallback(() => {
    setLeavesDensity((prev) => {
      const idx = LEAVES_ORDER.indexOf(prev);
      return LEAVES_ORDER[(idx + 1) % LEAVES_ORDER.length];
    });
  }, []);

  return (
    <main className="relative h-screen w-screen overflow-hidden bg-[#1e1c28]">
      {/* Full-viewport Interactive 3D Sanctuary */}
      <SanctuaryCanvas
        agents={agents}
        links={links}
        claudeUsage={claudeUsage}
        selectedAgentId={selectedAgentId}
        hoveredAgentId={hoveredAgentId}
        neuralView={neuralView}
        leavesDensity={leavesDensity}
        focusResetNonce={focusResetNonce}
        pulseRequest={pulseRequest}
        onSelectAgent={handleSelectAgent}
        onHoverAgent={setHoveredAgentId}
      />

      {/* Minimal Top Header */}
      <TopBar
        counts={counts}
        neuralView={neuralView}
        leavesDensity={leavesDensity}
        liveSim={liveSim}
        isPlaying={isPlaying}
        volume={volume}
        muteSfx={muteSfx}
        hasSelectedAgent={Boolean(selectedAgentId)}
        bridgeConnected={bridgeMode === 'live'}
        onSelectByStatus={handleSelectByStatus}
        onOverview={handleOverview}
        onOpenSubAgents={() => setSubAgentsOverviewOpen(true)}
        onOpenConnect={() => setConnectOpen(true)}
        onToggleNeuralView={() => setNeuralView((v) => !v)}
        onCycleLeaves={handleCycleLeaves}
        onToggleLiveSim={() => setLiveSim((v) => !v)}
        onTogglePlay={handleTogglePlay}
        onVolumeChange={handleVolumeChange}
        onToggleMuteSfx={handleToggleMuteSfx}
      />

      {/* Collapsible Left Queue Sidebar */}
      <AgentSidebar
        agents={agents}
        selectedAgentId={selectedAgentId}
        isOpen={sidebarOpen}
        onToggleOpen={() => setSidebarOpen((o) => !o)}
        onSelectAgent={handleSelectAgent}
        onHoverAgent={setHoveredAgentId}
        onOpenSpawnModal={() => setSpawnOpen(true)}
        onOpenOverviewModal={() => setSubAgentsOverviewOpen(true)}
      />

      {/* Contextual Right Agent Inspector */}
      <AgentInspector
        agent={selectedAgent}
        parentName={parentAgentName}
        claudeUsage={claudeUsage}
        prefillCommand={prefillCommand}
        onClearPrefill={() => setPrefillCommand(null)}
        onClose={handleOverview}
        onChangeStatus={handleChangeStatus}
        onToggleSubtask={handleToggleSubtask}
        onApprove={handleApprove}
        onRequestRevision={handleRequestRevision}
        onTogglePause={handleTogglePause}
        onPingParent={handlePingParent}
        onUpdateBuildUrl={handleUpdateBuildUrl}
        onSendCommand={handleSendCommand}
      />

      {/* Quiet bottom navigation hint */}
      <div className="pointer-events-none fixed bottom-3 left-1/2 -translate-x-1/2 z-10 hidden sm:flex items-center gap-2 rounded-full bg-[#12111a]/65 border border-white/10 px-3.5 py-1 text-[11px] text-[#cec5ba]">
        <span>Drag to orbit</span>
        <span aria-hidden="true">·</span>
        <span>Scroll to zoom</span>
        <span aria-hidden="true">·</span>
        <span>Right-drag to pan</span>
        <span aria-hidden="true">·</span>
        <span>ESC overview</span>
      </div>

      {/* Spawn Sub-Agent Modal */}
      <SpawnAgentModal
        isOpen={spawnOpen}
        existingAgents={agents}
        onClose={() => setSpawnOpen(false)}
        onSpawn={handleSpawnAgent}
      />

      {/* Clean Full Sub-Agents Overview Modal */}
      <SubAgentsOverviewModal
        isOpen={subAgentsOverviewOpen}
        agents={agents}
        claudeUsage={claudeUsage}
        onClose={() => setSubAgentsOverviewOpen(false)}
        onFocusAgent={handleSelectAgent}
        onSuggestEdit={handleSuggestEdit}
        onApprove={handleApprove}
        onTogglePause={handleTogglePause}
        onOpenSpawnModal={() => setSpawnOpen(true)}
      />

      {/* Connect Claude & Export Source Modal */}
      <ConnectExportModal
        isOpen={connectOpen}
        claudeUsage={claudeUsage}
        bridgeMode={bridgeMode}
        lastSync={lastSync}
        syncedAgentCount={syncedAgentCount}
        onClose={() => setConnectOpen(false)}
        onRefreshBridge={() => void refreshBridge()}
      />
    </main>
  );
}
