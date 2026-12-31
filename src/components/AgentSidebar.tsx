import React, { useState } from 'react';
import { ChevronLeft, ChevronRight, ExternalLink, LayoutGrid, Plus } from 'lucide-react';
import type { AgentNode, AgentQueueFilter } from '../types/agent';
import {
  filterAgentsByQueueTab,
  sanitizeBuildUrl,
  STATUS_META,
  timeAgo,
} from '../utils/agentLogic';

interface AgentSidebarProps {
  agents: AgentNode[];
  demo: boolean;
  problem: string | null;
  hidden: number;
  selectedAgentId: string | null;
  isOpen: boolean;
  onToggleOpen: () => void;
  onSelectAgent: (id: string) => void;
  onHoverAgent: (id: string | null) => void;
  onOpenSpawnModal: () => void;
  onOpenOverviewModal: () => void;
}

const TABS: Array<{ id: AgentQueueFilter; label: string }> = [
  { id: 'all', label: 'All' },
  { id: 'running', label: 'Busy' },
  { id: 'waiting', label: 'You' },
  { id: 'done', label: 'Done' },
];

export const AgentSidebar: React.FC<AgentSidebarProps> = ({
  agents: allAgents,
  demo,
  problem,
  hidden,
  selectedAgentId,
  isOpen,
  onToggleOpen,
  onSelectAgent,
  onHoverAgent,
  onOpenSpawnModal,
  onOpenOverviewModal,
}) => {
  const [filter, setFilter] = useState<AgentQueueFilter>('all');
  const agents = demo ? allAgents : allAgents.filter((a) => !a.isOrchestrator);

  if (!isOpen) {
    return (
      <div className="pointer-events-auto fixed left-4 top-[68px] z-20 flex flex-col gap-2">
        <button
          type="button"
          onClick={onToggleOpen}
          aria-label="Open agent queue sidebar"
          className="koyo-panel flex items-center gap-2 rounded-xl px-3 py-2 text-xs font-medium text-[#eee6de] hover:bg-white/10 transition-colors cursor-pointer"
        >
          <span>Agents ({agents.length})</span>
          <ChevronRight className="w-3.5 h-3.5 text-[#c8beb3]" aria-hidden="true" />
        </button>
      </div>
    );
  }

  const visibleAgents = filterAgentsByQueueTab(agents, filter);

  return (
    <aside
      aria-label="Active agents and tasks"
      className="koyo-panel pointer-events-auto fixed left-4 top-[68px] bottom-12 z-20 flex w-[252px] max-w-[calc(100vw-2rem)] flex-col rounded-2xl overflow-hidden koyo-enter"
    >
      {/* Header */}
      <div className="flex items-center justify-between border-b border-white/10 px-3.5 py-3">
        <div>
          <h2 className="text-sm font-semibold text-[#f5efe8]">Agents</h2>
          <p className="text-[11px] text-[#afa59b]">
            {demo
              ? 'Demo, made-up data'
              : `${agents.length} in the last day${hidden ? `, ${hidden} more not shown` : ''}`}
          </p>
        </div>
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={onOpenOverviewModal}
            aria-label="Open full sub-agents overview"
            className="flex h-7 w-7 items-center justify-center rounded-lg text-[#cfc5ba] hover:bg-white/10 hover:text-white transition-colors cursor-pointer"
          >
            <LayoutGrid className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={onToggleOpen}
            aria-label="Collapse agent queue sidebar"
            className="flex h-7 w-7 items-center justify-center rounded-lg text-[#cfc5ba] hover:bg-white/10 hover:text-white transition-colors cursor-pointer"
          >
            <ChevronLeft className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>
      </div>

      {/* Clean Filter Tabs */}
      <div className="grid grid-cols-4 gap-1 border-b border-white/8 p-2 bg-white/[0.02]">
        {TABS.map((t) => {
          const active = filter === t.id;
          const count = filterAgentsByQueueTab(agents, t.id).length;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => setFilter(t.id)}
              className={`rounded-lg py-1 text-[11px] font-medium transition-colors cursor-pointer whitespace-nowrap ${
                active
                  ? 'bg-white/14 text-white'
                  : 'text-[#afa59b] hover:bg-white/8 hover:text-[#eee6de]'
              }`}
            >
              {t.label} <span className="font-mono text-[10px] opacity-70">{count}</span>
            </button>
          );
        })}
      </div>

      {problem && (
        <p
          role="alert"
          className="border-b border-white/8 px-3.5 py-2 text-[11px] leading-snug text-[#fbbf24]"
        >
          {problem}
        </p>
      )}

      {/* Clean Agent Cards */}
      <div className="koyo-scroll flex-1 overflow-y-auto px-2.5 py-2 space-y-1.5">
        {visibleAgents.length === 0 ? (
          <div className="py-8 text-center text-[11px] text-[#9e948a]">
            {agents.length === 0
              ? 'No Claude Code sessions in the last day. Start one with claude and it appears here.'
              : 'No agents in this filter.'}
          </div>
        ) : (
          visibleAgents.map((agent) => {
            const meta = STATUS_META[agent.status];
            const isSelected = selectedAgentId === agent.id;
            const safeUrl = sanitizeBuildUrl(agent.buildUrl);
            return (
              <div
                key={agent.id}
                onMouseEnter={() => onHoverAgent(agent.id)}
                onMouseLeave={() => onHoverAgent(null)}
                className={`rounded-xl px-2.5 py-1.5 transition-colors border ${
                  isSelected
                    ? 'bg-white/12 border-[#f5b78d]/45'
                    : 'bg-white/[0.03] border-transparent hover:bg-white/[0.08] hover:border-white/10'
                }`}
              >
                <button
                  type="button"
                  onClick={() => onSelectAgent(agent.id)}
                  className="w-full text-left cursor-pointer"
                >
                  <div className="flex items-center justify-between gap-2 mb-0.5">
                    <div className="flex items-center gap-1.5 min-w-0">
                      <span
                        className="h-1.5 w-1.5 rounded-full shrink-0"
                        style={{ backgroundColor: meta.color }}
                        aria-hidden="true"
                      />
                      <span className="text-xs font-medium text-[#f5efe8] truncate">
                        {agent.name}
                      </span>
                    </div>
                    <span className="font-mono text-[10px] tabular-nums text-[#cfc5ba] shrink-0">
                      {demo ? `${agent.progress}%` : timeAgo(agent.updatedAt)}
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-2 text-[10px] text-[#a99f95] mb-1">
                    <span className="truncate">{agent.role}</span>
                    <span
                      className="shrink-0"
                      style={{ color: agent.attention ? meta.color : undefined }}
                    >
                      {meta.shortLabel}
                    </span>
                  </div>
                  {agent.attention && (
                    <p className="mb-1 text-[11px] leading-snug text-[#f5efe8]">
                      {agent.attention}
                    </p>
                  )}
                  {agent.progress !== null && (
                    <div className="h-1 w-full overflow-hidden rounded-full bg-white/10">
                      <div
                        className="h-full rounded-full transition-all duration-300"
                        style={{
                          width: `${agent.progress}%`,
                          backgroundColor: meta.color,
                        }}
                      />
                    </div>
                  )}
                </button>
                {safeUrl && (
                  <div className="mt-1 flex items-center justify-end">
                    <a
                      href={safeUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      aria-label={`Open build link for ${agent.name}`}
                      className="inline-flex items-center gap-1 text-[10px] font-medium text-[#99f6e4] hover:text-[#ccfbf1] transition-colors"
                    >
                      <span>Open Build</span>
                      <ExternalLink className="w-2.5 h-2.5" aria-hidden="true" />
                    </a>
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>

      {demo && (
        <div className="border-t border-white/10 p-2.5">
          <button
            type="button"
            onClick={onOpenSpawnModal}
            className="w-full flex items-center justify-center gap-1.5 rounded-xl bg-[#f5b78d] px-3 py-2 text-xs font-semibold text-[#1a1621] hover:bg-[#ffcca6] transition-colors cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Spawn Sub-Agent</span>
          </button>
        </div>
      )}
    </aside>
  );
};
