import React, { useState, useRef, useEffect } from 'react';
import {
  Activity,
  Compass,
  Download,
  LayoutGrid,
  Leaf,
  Network,
  Pause,
  Play,
  Volume2,
  VolumeX,
} from 'lucide-react';
import type { AgentStatus, LeavesDensity } from '../types/agent';

interface TopBarProps {
  counts: {
    working: number;
    needs_review: number;
    blocked: number;
    calmCount: number;
  };
  neuralView: boolean;
  leavesDensity: LeavesDensity;
  liveSim: boolean;
  isPlaying: boolean;
  volume: number;
  muteSfx: boolean;
  hasSelectedAgent: boolean;
  bridgeConnected: boolean;
  onSelectByStatus: (status: AgentStatus | 'calm') => void;
  onOverview: () => void;
  onOpenSubAgents: () => void;
  onOpenConnect: () => void;
  onToggleNeuralView: () => void;
  onCycleLeaves: () => void;
  onToggleLiveSim: () => void;
  onTogglePlay: () => void;
  onVolumeChange: (v: number) => void;
  onToggleMuteSfx: () => void;
}

const LEAVES_LABELS: Record<LeavesDensity, string> = {
  calm: 'Calm',
  breeze: 'Breeze',
  lush: 'Lush',
};

export const TopBar: React.FC<TopBarProps> = ({
  counts,
  neuralView,
  leavesDensity,
  liveSim,
  isPlaying,
  volume,
  muteSfx,
  hasSelectedAgent,
  bridgeConnected,
  onSelectByStatus,
  onOverview,
  onOpenSubAgents,
  onOpenConnect,
  onToggleNeuralView,
  onCycleLeaves,
  onToggleLiveSim,
  onTogglePlay,
  onVolumeChange,
  onToggleMuteSfx,
}) => {
  const [audioOpen, setAudioOpen] = useState(false);
  const popoverRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!audioOpen) return;
    const onDocClick = (e: MouseEvent) => {
      if (popoverRef.current && !popoverRef.current.contains(e.target as Node)) {
        setAudioOpen(false);
      }
    };
    window.addEventListener('mousedown', onDocClick);
    return () => window.removeEventListener('mousedown', onDocClick);
  }, [audioOpen]);

  return (
    <header className="pointer-events-none fixed top-0 left-0 right-0 z-20 flex items-center justify-between gap-3 px-4 py-3 sm:px-5">
      {/* Brand Lockup */}
      <div className="koyo-panel pointer-events-auto flex items-center gap-3 rounded-xl px-3.5 py-2 shrink-0">
        <div className="flex items-baseline gap-2">
          <h1 className="font-display text-lg font-semibold tracking-tight text-[#f7efe6] whitespace-nowrap">
            KŌYŌ
          </h1>
          <span className="text-xs text-[#e3a384] whitespace-nowrap" aria-hidden="true">
            紅葉
          </span>
        </div>
        <span className="hidden md:inline-block h-3.5 w-px bg-white/15" aria-hidden="true" />
        <span className="hidden md:inline-block text-xs font-medium text-[#cfc5ba] whitespace-nowrap">
          Agent Sanctuary
        </span>
      </div>

      {/* Live System Summary Counts (clickable triage shortcuts) */}
      <nav
        aria-label="Agent status summary"
        className="koyo-panel pointer-events-auto hidden lg:flex items-center gap-1 rounded-xl p-1"
      >
        <button
          type="button"
          onClick={() => onSelectByStatus('working')}
          className="flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium text-[#e9e2da] hover:bg-white/10 transition-colors cursor-pointer whitespace-nowrap"
          aria-label={`Jump to working agents (${counts.working})`}
        >
          <span className="w-2 h-2 rounded-full bg-[#2dd4bf]" aria-hidden="true" />
          <span className="font-mono tabular-nums">{counts.working}</span>
          <span className="text-[#c5bbb0]">Working</span>
        </button>

        <button
          type="button"
          onClick={() => onSelectByStatus('needs_review')}
          className="flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium text-[#e9e2da] hover:bg-white/10 transition-colors cursor-pointer whitespace-nowrap"
          aria-label={`Jump to agents needing review (${counts.needs_review})`}
        >
          <span className="w-2 h-2 rounded-full bg-[#f59e0b]" aria-hidden="true" />
          <span className="font-mono tabular-nums">{counts.needs_review}</span>
          <span className="text-[#c5bbb0]">Needs Review</span>
        </button>

        <button
          type="button"
          onClick={() => onSelectByStatus('blocked')}
          className="flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium text-[#e9e2da] hover:bg-white/10 transition-colors cursor-pointer whitespace-nowrap"
          aria-label={`Jump to blocked agents (${counts.blocked})`}
        >
          <span className="w-2 h-2 rounded-full bg-[#ef4444]" aria-hidden="true" />
          <span className="font-mono tabular-nums">{counts.blocked}</span>
          <span className="text-[#c5bbb0]">Blocked</span>
        </button>

        <button
          type="button"
          onClick={() => onSelectByStatus('calm')}
          className="flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium text-[#e9e2da] hover:bg-white/10 transition-colors cursor-pointer whitespace-nowrap"
          aria-label={`Jump to idle or completed agents (${counts.calmCount})`}
        >
          <span className="w-2 h-2 rounded-full bg-[#4ade80]" aria-hidden="true" />
          <span className="font-mono tabular-nums">{counts.calmCount}</span>
          <span className="text-[#c5bbb0]">Idle</span>
        </button>
      </nav>

      {/* Right Scene & Audio Controls */}
      <div className="koyo-panel pointer-events-auto flex items-center gap-1 rounded-xl p-1 shrink-0">
        <button
          type="button"
          onClick={onOverview}
          aria-label="Reset camera to town overview"
          className={`flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
            hasSelectedAgent
              ? 'bg-[#f5b78d]/20 text-[#ffd8bc] hover:bg-[#f5b78d]/30'
              : 'text-[#dfd6cc] hover:bg-white/10'
          }`}
        >
          <Compass className="w-3.5 h-3.5" aria-hidden="true" />
          <span className="hidden sm:inline">Overview</span>
        </button>

        <button
          type="button"
          onClick={onOpenSubAgents}
          aria-label="Open sub-agents overview"
          className="flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium text-[#dfd6cc] hover:bg-white/10 transition-colors cursor-pointer whitespace-nowrap"
        >
          <LayoutGrid className="w-3.5 h-3.5 text-[#f5b78d]" aria-hidden="true" />
          <span className="hidden md:inline">Sub-Agents</span>
        </button>

        <button
          type="button"
          onClick={onOpenConnect}
          aria-label="Connect Claude and download source code"
          className={`flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
            bridgeConnected
              ? 'bg-[#4ade80]/15 text-[#bbf7d0] hover:bg-[#4ade80]/25'
              : 'text-[#dfd6cc] hover:bg-white/10'
          }`}
        >
          <Download className="w-3.5 h-3.5" aria-hidden="true" />
          <span className="hidden lg:inline">
            {bridgeConnected ? 'Live · Export' : 'Connect / Export'}
          </span>
        </button>

        <button
          type="button"
          onClick={onToggleNeuralView}
          aria-pressed={neuralView}
          aria-label={neuralView ? 'Hide neural links' : 'Show neural links'}
          className={`flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
            neuralView
              ? 'bg-[#2dd4bf]/18 text-[#99f6e4]'
              : 'text-[#b8afa6] hover:bg-white/10 hover:text-[#f0e8df]'
          }`}
        >
          <Network className="w-3.5 h-3.5" aria-hidden="true" />
          <span className="hidden sm:inline">Neural View</span>
        </button>

        <button
          type="button"
          onClick={onCycleLeaves}
          aria-label={`Leaves density: ${LEAVES_LABELS[leavesDensity]}. Click to change.`}
          className="flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium text-[#dfd6cc] hover:bg-white/10 transition-colors cursor-pointer whitespace-nowrap"
        >
          <Leaf className="w-3.5 h-3.5 text-[#ffb7c5]" aria-hidden="true" />
          <span className="hidden md:inline">{LEAVES_LABELS[leavesDensity]}</span>
        </button>

        <button
          type="button"
          onClick={onToggleLiveSim}
          aria-pressed={liveSim}
          aria-label={liveSim ? 'Pause live activity simulation' : 'Start live activity simulation'}
          className={`flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
            liveSim
              ? 'bg-[#f59e0b]/18 text-[#fde68a]'
              : 'text-[#b8afa6] hover:bg-white/10 hover:text-[#f0e8df]'
          }`}
        >
          <Activity className="w-3.5 h-3.5" aria-hidden="true" />
          <span className="hidden xl:inline">Live Sim</span>
        </button>

        <span className="h-4 w-px bg-white/12 mx-0.5" aria-hidden="true" />

        {/* Audio Control Popover */}
        <div ref={popoverRef} className="relative">
          <button
            type="button"
            onClick={() => setAudioOpen((o) => !o)}
            aria-expanded={audioOpen}
            aria-label="Audio settings"
            className={`flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
              isPlaying
                ? 'bg-[#f5b78d]/20 text-[#ffd8bc]'
                : 'text-[#dfd6cc] hover:bg-white/10'
            }`}
          >
            {isPlaying ? (
              <Volume2 className="w-3.5 h-3.5" aria-hidden="true" />
            ) : (
              <VolumeX className="w-3.5 h-3.5" aria-hidden="true" />
            )}
            <span className="hidden sm:inline">{isPlaying ? 'Playing' : 'Audio'}</span>
          </button>

          {audioOpen && (
            <div className="koyo-panel koyo-enter absolute right-0 top-full mt-2 w-60 rounded-xl p-3.5 z-30">
              <div className="flex items-center justify-between mb-3">
                <div>
                  <div className="text-xs font-semibold text-[#f5efe8]">
                    Ambient Soundscape
                  </div>
                  <div className="text-[11px] text-[#aea49a]">
                    Slow Japanese Lofi
                  </div>
                </div>
                <button
                  type="button"
                  onClick={onTogglePlay}
                  aria-label={isPlaying ? 'Pause music' : 'Play music'}
                  className="flex items-center justify-center w-8 h-8 rounded-full bg-[#f5b78d] text-[#1a1621] hover:bg-[#ffcca6] transition-colors cursor-pointer"
                >
                  {isPlaying ? (
                    <Pause className="w-3.5 h-3.5" aria-hidden="true" />
                  ) : (
                    <Play className="w-3.5 h-3.5 ml-0.5" aria-hidden="true" />
                  )}
                </button>
              </div>

              <label className="block mb-3">
                <div className="flex items-center justify-between text-[11px] text-[#cfc5ba] mb-1.5">
                  <span>Volume</span>
                  <span className="font-mono tabular-nums">{Math.round(volume * 100)}%</span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.05}
                  value={volume}
                  onChange={(e) => onVolumeChange(Number(e.target.value))}
                  className="koyo-range w-full"
                />
              </label>

              <button
                type="button"
                onClick={onToggleMuteSfx}
                aria-pressed={muteSfx}
                className="w-full flex items-center justify-between rounded-lg border border-white/10 px-2.5 py-1.5 text-xs text-[#dfd6cc] hover:bg-white/10 transition-colors cursor-pointer"
              >
                <span>Chime SFX</span>
                <span className="font-mono text-[11px] text-[#f5b78d]">
                  {muteSfx ? 'Muted' : 'On'}
                </span>
              </button>
            </div>
          )}
        </div>
      </div>
    </header>
  );
};
