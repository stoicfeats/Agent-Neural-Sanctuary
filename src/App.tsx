import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { DEMO_USAGE } from './data/initialAgents';
import type {
  AgentStatus,
  LeavesDensity,
  LiveAgent,
  PulseRequest,
  TokenUsage,
} from './types/agent';
import { sanitizeBuildUrl, STATUS_META, summarizeStatuses } from './utils/agentLogic';
import { HUB_ID, placeInTown } from './utils/town';
import { useDemoAgents } from './hooks/useDemoAgents';
import { useLiveAgents } from './hooks/useLiveAgents';
import { SanctuaryCanvas } from './scene/SanctuaryCanvas';
import { TopBar } from './components/TopBar';
import { AgentSidebar } from './components/AgentSidebar';
import { AgentInspector } from './components/AgentInspector';
import { SpawnAgentModal } from './components/SpawnAgentModal';
import { SubAgentsOverviewModal } from './components/SubAgentsOverviewModal';
import { ConnectModal } from './components/ConnectModal';
import { type ChimeKind, KoyoSoundscape } from './audio/soundscape';

const LEAVES_ORDER: LeavesDensity[] = ['calm', 'breeze', 'lush'];
const DEMO_KEY = 'koyo-demo';
const NO_USAGE: TokenUsage = { input: 0, output: 0, cacheRead: 0, budget: null };
const EMPTY_TOWN = placeInTown([], new Map());

export default function App() {
  const [demo, setDemo] = useState(() => localStorage.getItem(DEMO_KEY) === 'on');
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

  // Audio state
  const soundscapeRef = useRef<KoyoSoundscape | null>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [volume, setVolume] = useState(0.45);
  const [muteSfx, setMuteSfx] = useState(false);

  const pulseCounterRef = useRef(1);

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

  const playChime = useCallback(
    (kind: ChimeKind) => getSoundscape().playChime(kind),
    [getSoundscape],
  );

  const handleLiveActivity = useCallback(
    (agent: LiveAgent) =>
      firePulse(agent.id, agent.parentId ?? HUB_ID, STATUS_META[agent.status].color),
    [firePulse],
  );
  const live = useLiveAgents({ enabled: !demo, onActivity: handleLiveActivity });
  const demoTown = useDemoAgents({
    running: demo && liveSim,
    firePulse,
    playChime,
    onSelect: setSelectedAgentId,
  });

  const town = demo ? demoTown : live.agents.length ? live : EMPTY_TOWN;
  const { agents, links } = town;
  const usage = demo ? DEMO_USAGE : (live.snapshot?.usage ?? NO_USAGE);
  const problem = demo ? null : (live.error ?? live.snapshot?.warning ?? null);

  const handleToggleDemo = useCallback(() => {
    setSelectedAgentId(null);
    setHoveredAgentId(null);
    setDemo((prev) => {
      localStorage.setItem(DEMO_KEY, prev ? 'off' : 'on');
      return !prev;
    });
  }, []);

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

  const counts = useMemo(
    () => summarizeStatuses(agents.filter((a) => demo || !a.isOrchestrator)),
    [agents, demo],
  );
  const attention = counts.needs_review + counts.blocked;

  useEffect(() => {
    document.title = `${attention && !demo ? `(${attention}) ` : ''}KŌYŌ — Agent Neural Sanctuary`;
  }, [attention, demo]);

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
        !demo && a.isOrchestrator
          ? false
          : status === 'calm'
            ? a.status === 'idle' || a.status === 'completed'
            : a.status === status,
      );
      if (match) {
        handleSelectAgent(match.id);
      }
    },
    [agents, demo, handleSelectAgent],
  );

  const handleSuggestEdit = useCallback(
    (agentId: string) => {
      const target = agents.find((a) => a.id === agentId);
      if (!target) return;
      const safeUrl = sanitizeBuildUrl(target.buildUrl);
      setSelectedAgentId(agentId);
      setPrefillCommand(
        safeUrl ? `Edit build at ${safeUrl}: ` : `Suggest edits for ${target.name}: `,
      );
      getSoundscape().playChime('select');
    },
    [agents, getSoundscape],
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
        usage={usage}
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
        demo={demo}
        problem={Boolean(problem)}
        liveSim={liveSim}
        isPlaying={isPlaying}
        volume={volume}
        muteSfx={muteSfx}
        hasSelectedAgent={Boolean(selectedAgentId)}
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
        demo={demo}
        problem={problem}
        hidden={demo ? 0 : (live.snapshot?.hidden ?? 0)}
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
        demo={demo}
        parentName={parentAgentName}
        usage={usage}
        prefillCommand={prefillCommand}
        onClearPrefill={() => setPrefillCommand(null)}
        onClose={handleOverview}
        onChangeStatus={demoTown.handleChangeStatus}
        onToggleSubtask={demoTown.handleToggleSubtask}
        onApprove={demoTown.handleApprove}
        onRequestRevision={demoTown.handleRequestRevision}
        onTogglePause={demoTown.handleTogglePause}
        onPingParent={demoTown.handlePingParent}
        onUpdateBuildUrl={demoTown.handleUpdateBuildUrl}
        onSendCommand={demoTown.handleSendCommand}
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
        onSpawn={demoTown.handleSpawnAgent}
      />

      {/* Clean Full Sub-Agents Overview Modal */}
      <SubAgentsOverviewModal
        isOpen={subAgentsOverviewOpen}
        demo={demo}
        agents={agents}
        usage={usage}
        onClose={() => setSubAgentsOverviewOpen(false)}
        onFocusAgent={handleSelectAgent}
        onSuggestEdit={handleSuggestEdit}
        onApprove={demoTown.handleApprove}
        onTogglePause={demoTown.handleTogglePause}
        onOpenSpawnModal={() => setSpawnOpen(true)}
      />

      <ConnectModal
        isOpen={connectOpen}
        demo={demo}
        snapshot={live.snapshot}
        problem={problem}
        onClose={() => setConnectOpen(false)}
        onRefresh={() => void live.refresh()}
        onToggleDemo={handleToggleDemo}
      />
    </main>
  );
}
