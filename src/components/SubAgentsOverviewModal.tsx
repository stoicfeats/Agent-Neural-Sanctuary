import React, { useState } from 'react';
import {
  CheckCircle2,
  ExternalLink,
  Focus,
  MessageSquarePlus,
  PauseCircle,
  PlayCircle,
  Plus,
  X,
} from 'lucide-react';
import type { AgentNode, AgentQueueFilter, TokenUsage } from '../types/agent';
import { CopyCommand } from './CopyCommand';
import {
  filterAgentsByQueueTab,
  formatTokenCount,
  sanitizeBuildUrl,
  STATUS_META,
  timeAgo,
} from '../utils/agentLogic';

interface SubAgentsOverviewModalProps {
  isOpen: boolean;
  agents: AgentNode[];
  usage: TokenUsage;
  demo: boolean;
  onClose: () => void;
  onFocusAgent: (id: string) => void;
  onSuggestEdit: (id: string) => void;
  onApprove: (id: string) => void;
  onTogglePause: (id: string) => void;
  onOpenSpawnModal: () => void;
}

const FILTER_TABS: Array<{ id: AgentQueueFilter; label: string }> = [
  { id: 'all', label: 'All' },
  { id: 'running', label: 'Running' },
  { id: 'waiting', label: 'Needs you' },
  { id: 'done', label: 'Idle / Done' },
];

export const SubAgentsOverviewModal: React.FC<SubAgentsOverviewModalProps> = ({
  isOpen,
  agents: allAgents,
  usage,
  demo,
  onClose,
  onFocusAgent,
  onSuggestEdit,
  onApprove,
  onTogglePause,
  onOpenSpawnModal,
}) => {
  const [tab, setTab] = useState<AgentQueueFilter>('all');
  const agents = demo ? allAgents : allAgents.filter((a) => !a.isOrchestrator);

  if (!isOpen) return null;

  const filtered = filterAgentsByQueueTab(agents, tab);
  const runningCount = filterAgentsByQueueTab(agents, 'running').length;
  const waitingCount = filterAgentsByQueueTab(agents, 'waiting').length;
  const doneCount = filterAgentsByQueueTab(agents, 'done').length;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4"
      role="presentation"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="subagents-overview-title"
        className="koyo-panel koyo-enter flex max-h-[84vh] w-full max-w-4xl flex-col rounded-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/10 px-5 py-4">
          <div>
            <h2
              id="subagents-overview-title"
              className="font-display text-xl font-semibold text-[#f7efe6]"
            >
              All agents
            </h2>
            <p className="text-xs text-[#afa59b]">
              {runningCount} running · {waitingCount} need you · {doneCount} idle/done · tokens
              today:{' '}
              <span className="font-mono tabular-nums text-[#86efac]">
                {formatTokenCount(usage.input + usage.output)}
              </span>
            </p>
          </div>
          <div className="flex items-center gap-2">
            {demo && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenSpawnModal();
                }}
                className="flex items-center gap-1.5 rounded-xl bg-[#f5b78d] px-3 py-1.5 text-xs font-semibold text-[#1a1621] hover:bg-[#ffcca6] transition-colors cursor-pointer whitespace-nowrap"
              >
                <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Spawn Sub-Agent</span>
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="Close sub-agents overview"
              className="flex h-8 w-8 items-center justify-center rounded-lg text-[#cfc5ba] hover:bg-white/10 transition-colors cursor-pointer"
            >
              <X className="w-4 h-4" aria-hidden="true" />
            </button>
          </div>
        </div>

        {/* Clean Segmented Filter Tabs */}
        <div className="flex items-center gap-1 border-b border-white/8 px-5 py-2.5 bg-white/[0.02]">
          {FILTER_TABS.map((item) => {
            const active = tab === item.id;
            const count = filterAgentsByQueueTab(agents, item.id).length;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setTab(item.id)}
                className={`flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                  active
                    ? 'bg-white/14 text-white'
                    : 'text-[#b8aea3] hover:bg-white/8 hover:text-[#f0e8df]'
                }`}
              >
                <span>{item.label}</span>
                <span className="font-mono text-[10px] tabular-nums opacity-75">{count}</span>
              </button>
            );
          })}
        </div>

        {/* Clean Overview Rows */}
        <div className="koyo-scroll flex-1 overflow-y-auto px-5 py-3 space-y-2">
          {filtered.length === 0 ? (
            <div className="py-12 text-center text-xs text-[#a59b91]">
              No agents in this view right now.
            </div>
          ) : (
            filtered.map((agent) => {
              const meta = STATUS_META[agent.status];
              const safeUrl = sanitizeBuildUrl(agent.buildUrl);
              const isPaused = agent.status === 'idle';
              return (
                <div
                  key={agent.id}
                  className={`grid grid-cols-1 items-center gap-3 rounded-xl border border-white/8 bg-white/[0.03] px-4 py-3 hover:border-white/16 transition-colors ${
                    demo
                      ? 'md:grid-cols-[minmax(0,1.4fr)_minmax(0,1.6fr)_auto]'
                      : 'md:grid-cols-[minmax(0,1.4fr)_minmax(0,1.6fr)_176px]'
                  }`}
                >
                  {/* Name, Role, Status */}
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 mb-0.5">
                      <span
                        className="h-2 w-2 rounded-full shrink-0"
                        style={{ backgroundColor: meta.color }}
                        aria-hidden="true"
                      />
                      <span className="text-sm font-medium text-[#f7efe6] truncate">
                        {agent.name}
                      </span>
                      <span className="text-[11px] text-[#aea49a] shrink-0">
                        · {meta.shortLabel}
                      </span>
                    </div>
                    <p className="text-xs text-[#a99f95] truncate">
                      {agent.role}
                      {agent.updatedAt
                        ? ` · ${timeAgo(agent.updatedAt)}`
                        : ` · ${agent.stationName}`}
                    </p>
                  </div>

                  {/* Task & Progress */}
                  <div className="min-w-0">
                    <p className="text-xs text-[#e2dad1] truncate mb-1.5">
                      {agent.attention ?? agent.latest ?? agent.currentTask}
                    </p>
                    {agent.progress !== null && (
                      <div className="flex items-center gap-2.5">
                        <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-white/10">
                          <div
                            className="h-full rounded-full transition-all duration-300"
                            style={{ width: `${agent.progress}%`, backgroundColor: meta.color }}
                          />
                        </div>
                        <span className="font-mono text-[11px] tabular-nums text-[#cfc5ba] w-9 text-right">
                          {agent.progress}%
                        </span>
                      </div>
                    )}
                  </div>

                  {/* Direct Actions & One-Click Build Link */}
                  <div className="flex flex-wrap items-center gap-1.5 justify-start md:justify-end">
                    {safeUrl && (
                      <a
                        href={safeUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        aria-label={`Open build for ${agent.name}`}
                        className="flex items-center gap-1 rounded-lg border border-[#2dd4bf]/30 bg-[#2dd4bf]/14 px-2.5 py-1.5 text-[11px] font-medium text-[#99f6e4] hover:bg-[#2dd4bf]/24 transition-colors whitespace-nowrap"
                      >
                        <ExternalLink className="w-3 h-3" aria-hidden="true" />
                        <span>Open Build</span>
                      </a>
                    )}
                    {agent.command && <CopyCommand command={agent.command} />}
                    {demo && (
                      <>
                        <button
                          type="button"
                          onClick={() => {
                            onClose();
                            onSuggestEdit(agent.id);
                          }}
                          className="flex items-center gap-1 rounded-lg border border-white/12 bg-white/[0.04] px-2.5 py-1.5 text-[11px] font-medium text-[#e7dfd6] hover:bg-white/10 transition-colors cursor-pointer whitespace-nowrap"
                        >
                          <MessageSquarePlus
                            className="w-3 h-3 text-[#f5b78d]"
                            aria-hidden="true"
                          />
                          <span>Suggest Edit</span>
                        </button>
                        {agent.status !== 'completed' ? (
                          <button
                            type="button"
                            onClick={() => onApprove(agent.id)}
                            aria-label={`Approve ${agent.name}`}
                            className="flex h-7 w-7 items-center justify-center rounded-lg border border-[#4ade80]/25 bg-[#4ade80]/12 text-[#86efac] hover:bg-[#4ade80]/24 transition-colors cursor-pointer"
                          >
                            <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                          </button>
                        ) : (
                          <span
                            className="hidden md:inline-block h-7 w-7 shrink-0"
                            aria-hidden="true"
                          />
                        )}
                        <button
                          type="button"
                          onClick={() => onTogglePause(agent.id)}
                          aria-label={isPaused ? `Resume ${agent.name}` : `Pause ${agent.name}`}
                          className="flex h-7 w-7 items-center justify-center rounded-lg border border-white/12 bg-white/[0.04] text-[#cfc5ba] hover:bg-white/10 transition-colors cursor-pointer"
                        >
                          {isPaused ? (
                            <PlayCircle className="w-3.5 h-3.5 text-[#2dd4bf]" aria-hidden="true" />
                          ) : (
                            <PauseCircle className="w-3.5 h-3.5" aria-hidden="true" />
                          )}
                        </button>
                      </>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        onClose();
                        onFocusAgent(agent.id);
                      }}
                      aria-label={`Focus ${agent.name} in 3D`}
                      className="flex h-7 w-7 items-center justify-center rounded-lg border border-white/12 bg-white/[0.04] text-[#cfc5ba] hover:bg-white/10 transition-colors cursor-pointer"
                    >
                      <Focus className="w-3.5 h-3.5" aria-hidden="true" />
                    </button>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
};
