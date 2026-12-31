import React, { useEffect, useRef, useState } from 'react';
import {
  CheckCircle2,
  ExternalLink,
  Link2,
  MessageSquarePlus,
  PauseCircle,
  Pencil,
  PlayCircle,
  Radio,
  RotateCcw,
  Send,
  X,
} from 'lucide-react';
import type { AgentNode, AgentStatus, ClaudeUsageSnapshot } from '../types/agent';
import { formatTokenCount, sanitizeBuildUrl, STATUS_META } from '../utils/agentLogic';

interface AgentInspectorProps {
  agent: AgentNode | null;
  parentName: string | null;
  claudeUsage: ClaudeUsageSnapshot;
  prefillCommand?: string | null;
  onClearPrefill?: () => void;
  onClose: () => void;
  onChangeStatus: (agentId: string, status: AgentStatus) => void;
  onToggleSubtask: (agentId: string, subtaskId: string) => void;
  onApprove: (agentId: string) => void;
  onRequestRevision: (agentId: string) => void;
  onTogglePause: (agentId: string) => void;
  onPingParent: (agentId: string) => void;
  onUpdateBuildUrl: (agentId: string, url: string) => void;
  onSendCommand: (agentId: string, command: string) => void;
}

const ALL_STATUSES: AgentStatus[] = [
  'working',
  'needs_review',
  'blocked',
  'idle',
  'completed',
];

export const AgentInspector: React.FC<AgentInspectorProps> = ({
  agent,
  parentName,
  claudeUsage,
  prefillCommand,
  onClearPrefill,
  onClose,
  onChangeStatus,
  onToggleSubtask,
  onApprove,
  onRequestRevision,
  onTogglePause,
  onPingParent,
  onUpdateBuildUrl,
  onSendCommand,
}) => {
  const [command, setCommand] = useState('');
  const [editingUrl, setEditingUrl] = useState(false);
  const [urlDraft, setUrlDraft] = useState('');
  const [urlError, setUrlError] = useState<string | null>(null);
  const commandInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (prefillCommand && agent) {
      setCommand(prefillCommand);
      onClearPrefill?.();
      window.setTimeout(() => commandInputRef.current?.focus(), 60);
    }
  }, [prefillCommand, agent, onClearPrefill]);

  useEffect(() => {
    setEditingUrl(false);
    setUrlDraft(agent?.buildUrl ?? '');
    setUrlError(null);
  }, [agent?.id, agent?.buildUrl]);

  if (!agent) return null;

  const meta = STATUS_META[agent.status];
  const isPaused = agent.status === 'idle';
  const safeBuildUrl = sanitizeBuildUrl(agent.buildUrl);
  const quotaColor =
    claudeUsage.remainingPct <= 15
      ? '#ef4444'
      : claudeUsage.remainingPct <= 35
        ? '#f59e0b'
        : '#4ade80';

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = command.trim();
    if (!trimmed) return;
    onSendCommand(agent.id, trimmed);
    setCommand('');
  };

  const handleSaveUrl = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = urlDraft.trim();
    if (!trimmed) {
      onUpdateBuildUrl(agent.id, '');
      setEditingUrl(false);
      setUrlError(null);
      return;
    }
    const sanitized = sanitizeBuildUrl(trimmed);
    if (!sanitized) {
      setUrlError('Use a valid http:// or https:// URL.');
      return;
    }
    onUpdateBuildUrl(agent.id, sanitized);
    setEditingUrl(false);
    setUrlError(null);
  };

  const handleSuggestEditHere = () => {
    const prefix = safeBuildUrl
      ? `Edit build at ${safeBuildUrl}: `
      : `Suggest edits for ${agent.name}: `;
    setCommand(prefix);
    window.setTimeout(() => commandInputRef.current?.focus(), 40);
  };

  return (
    <aside
      aria-label={`Inspector for ${agent.name}`}
      className="koyo-panel pointer-events-auto fixed right-4 top-[68px] bottom-12 z-20 flex w-[328px] max-w-[calc(100vw-2rem)] flex-col rounded-2xl overflow-hidden koyo-enter"
    >
      {/* Header */}
      <div className="flex items-start justify-between gap-2 border-b border-white/10 px-4 py-3.5">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <span
              className="h-2.5 w-2.5 rounded-full shrink-0"
              style={{ backgroundColor: meta.color }}
              aria-hidden="true"
            />
            <h2 className="text-sm font-semibold text-[#f7efe6] truncate">
              {agent.name}
            </h2>
          </div>
          <div className="mt-1 flex items-center gap-1.5 text-[11px] text-[#aea49a]">
            <span className="truncate">{agent.role}</span>
            <span aria-hidden="true">·</span>
            <span className="truncate">{agent.stationName}</span>
          </div>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close inspector and return to overview"
          className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-[#cfc5ba] hover:bg-white/10 hover:text-white transition-colors cursor-pointer"
        >
          <X className="w-4 h-4" aria-hidden="true" />
        </button>
      </div>

      {/* Scrollable Body */}
      <div className="koyo-scroll flex-1 overflow-y-auto px-4 py-3.5 space-y-4">
        {/* Claude Usage & Quota (Orchestrator Core only) */}
        {agent.isOrchestrator && (
          <div className="rounded-xl border border-white/12 bg-white/[0.04] p-3">
            <div className="flex items-center justify-between text-[11px] mb-1.5">
              <span className="font-medium text-[#e5ddd4]">Claude Usage Left</span>
              <span
                className="font-mono font-semibold tabular-nums"
                style={{ color: quotaColor }}
              >
                {claudeUsage.remainingPct}%
              </span>
            </div>
            <div className="h-2 w-full overflow-hidden rounded-full bg-white/10 mb-2">
              <div
                className="h-full rounded-full transition-all duration-300"
                style={{
                  width: `${claudeUsage.remainingPct}%`,
                  backgroundColor: quotaColor,
                }}
              />
            </div>
            <div className="grid grid-cols-2 gap-x-3 gap-y-1 text-[10px] text-[#b8aea3]">
              <span>
                Left:{' '}
                <span className="font-mono tabular-nums text-[#f0e8df]">
                  {formatTokenCount(claudeUsage.remainingTokens)}
                </span>
              </span>
              <span>
                Used:{' '}
                <span className="font-mono tabular-nums text-[#f0e8df]">
                  {formatTokenCount(claudeUsage.usedTokens)} /{' '}
                  {formatTokenCount(claudeUsage.budgetTokens)}
                </span>
              </span>
              <span>
                Requests:{' '}
                <span className="font-mono tabular-nums text-[#f0e8df]">
                  {claudeUsage.requestsToday}
                </span>
              </span>
              <span>
                Est. Cost:{' '}
                <span className="font-mono tabular-nums text-[#f0e8df]">
                  ${claudeUsage.estimatedCostUsd.toFixed(2)}
                </span>
              </span>
            </div>
            <div className="mt-1.5 flex items-center justify-between text-[10px] text-[#9b9187]">
              <span>{claudeUsage.resetWindow}</span>
              <span className="capitalize">
                {claudeUsage.source === 'anthropic'
                  ? 'Live API'
                  : claudeUsage.source === 'bridge'
                    ? 'Local Sync'
                    : 'Local Quota'}
              </span>
            </div>
          </div>
        )}

        {/* Current Task */}
        <div>
          <div className="text-[11px] font-medium text-[#b5aba0] mb-1">
            Current Task
          </div>
          <p className="text-xs leading-relaxed text-[#f0e8df]">
            {agent.currentTask}
          </p>
        </div>

        {/* Build Preview Link & Suggest Edit */}
        <div className="rounded-xl border border-white/10 bg-white/[0.03] p-3">
          <div className="flex items-center justify-between mb-2">
            <div className="flex items-center gap-1.5 text-[11px] font-medium text-[#c8beb3]">
              <Link2 className="w-3.5 h-3.5 text-[#2dd4bf]" aria-hidden="true" />
              <span>Build Preview Link</span>
            </div>
            <button
              type="button"
              onClick={() => {
                setEditingUrl((v) => !v);
                setUrlError(null);
                setUrlDraft(agent.buildUrl ?? '');
              }}
              aria-label="Edit build preview URL"
              className="flex items-center gap-1 text-[10px] text-[#b5aba0] hover:text-white transition-colors cursor-pointer"
            >
              <Pencil className="w-3 h-3" aria-hidden="true" />
              <span>{editingUrl ? 'Cancel' : 'Edit URL'}</span>
            </button>
          </div>

          {editingUrl ? (
            <form onSubmit={handleSaveUrl} className="space-y-2">
              <input
                type="text"
                value={urlDraft}
                onChange={(e) => {
                  setUrlDraft(e.target.value);
                  if (urlError) setUrlError(null);
                }}
                placeholder="http://localhost:5173"
                aria-label="Build preview URL"
                className="w-full rounded-lg border border-white/14 bg-black/35 px-2.5 py-1.5 text-[11px] text-[#f5efe8] placeholder:text-[#867c72] focus:outline-none focus:border-[#2dd4bf]"
              />
              {urlError && (
                <p className="text-[10px] text-[#f87171]">{urlError}</p>
              )}
              <button
                type="submit"
                className="w-full rounded-lg bg-[#2dd4bf]/20 border border-[#2dd4bf]/35 py-1.5 text-[11px] font-medium text-[#99f6e4] hover:bg-[#2dd4bf]/30 transition-colors cursor-pointer"
              >
                Save Link
              </button>
            </form>
          ) : (
            <div className="space-y-2">
              {safeBuildUrl ? (
                <p className="font-mono text-[10px] text-[#a9c8c4] truncate">
                  {safeBuildUrl}
                </p>
              ) : (
                <p className="text-[10px] text-[#948a80]">
                  No preview URL attached yet. Click Edit URL to link a local build.
                </p>
              )}
              <div className="flex items-center gap-1.5">
                {safeBuildUrl && (
                  <a
                    href={safeBuildUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex flex-1 items-center justify-center gap-1.5 rounded-lg border border-[#2dd4bf]/35 bg-[#2dd4bf]/16 px-2.5 py-1.5 text-[11px] font-medium text-[#99f6e4] hover:bg-[#2dd4bf]/26 transition-colors whitespace-nowrap"
                  >
                    <ExternalLink className="w-3 h-3" aria-hidden="true" />
                    <span>Open Build</span>
                  </a>
                )}
                <button
                  type="button"
                  onClick={handleSuggestEditHere}
                  className="flex flex-1 items-center justify-center gap-1.5 rounded-lg border border-white/12 bg-white/[0.05] px-2.5 py-1.5 text-[11px] font-medium text-[#f0e8df] hover:bg-white/12 transition-colors cursor-pointer whitespace-nowrap"
                >
                  <MessageSquarePlus className="w-3 h-3 text-[#f5b78d]" aria-hidden="true" />
                  <span>Suggest Edit</span>
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Status Control */}
        <div>
          <div className="text-[11px] font-medium text-[#b5aba0] mb-1.5">
            Status
          </div>
          <div className="grid grid-cols-3 gap-1.5">
            {ALL_STATUSES.map((s) => {
              const sm = STATUS_META[s];
              const active = agent.status === s;
              return (
                <button
                  key={s}
                  type="button"
                  onClick={() => onChangeStatus(agent.id, s)}
                  aria-pressed={active}
                  className={`flex items-center justify-center gap-1.5 rounded-lg border px-2 py-1.5 text-[11px] font-medium transition-colors cursor-pointer whitespace-nowrap ${
                    active
                      ? 'border-white/30 bg-white/14 text-white'
                      : 'border-white/8 bg-white/[0.03] text-[#c2b8ae] hover:bg-white/8'
                  }`}
                >
                  <span
                    className="h-1.5 w-1.5 rounded-full shrink-0"
                    style={{ backgroundColor: sm.color }}
                    aria-hidden="true"
                  />
                  <span>{sm.shortLabel}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Progress Bar */}
        <div>
          <div className="flex items-center justify-between text-[11px] mb-1.5">
            <span className="font-medium text-[#b5aba0]">Progress</span>
            <span className="font-mono tabular-nums text-[#f0e8df]">
              {agent.progress}%
            </span>
          </div>
          <div className="h-1.5 w-full overflow-hidden rounded-full bg-white/12">
            <div
              className="h-full rounded-full transition-all duration-300"
              style={{ width: `${agent.progress}%`, backgroundColor: meta.color }}
            />
          </div>
        </div>

        {/* Interactive Subtasks Checklist */}
        <div>
          <div className="text-[11px] font-medium text-[#b5aba0] mb-1.5">
            Step Timeline
          </div>
          <div className="space-y-1.5">
            {agent.subtasks.map((st) => (
              <label
                key={st.id}
                className="flex items-start gap-2.5 rounded-lg bg-white/[0.03] px-2.5 py-2 text-xs hover:bg-white/[0.07] transition-colors cursor-pointer"
              >
                <input
                  type="checkbox"
                  checked={st.done}
                  onChange={() => onToggleSubtask(agent.id, st.id)}
                  className="mt-0.5 h-3.5 w-3.5 rounded accent-[#2dd4bf] cursor-pointer"
                />
                <span
                  className={`leading-snug ${
                    st.done ? 'line-through text-[#948a80]' : 'text-[#ebe3da]'
                  }`}
                >
                  {st.label}
                </span>
              </label>
            ))}
          </div>
        </div>

        {/* One-Click Review & Action Buttons */}
        <div className="grid grid-cols-2 gap-1.5">
          <button
            type="button"
            onClick={() => onApprove(agent.id)}
            className="flex items-center justify-center gap-1.5 rounded-lg bg-[#4ade80]/18 border border-[#4ade80]/30 px-2.5 py-2 text-[11px] font-medium text-[#bbf7d0] hover:bg-[#4ade80]/28 transition-colors cursor-pointer whitespace-nowrap"
          >
            <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Approve & Complete</span>
          </button>

          <button
            type="button"
            onClick={() => onRequestRevision(agent.id)}
            className="flex items-center justify-center gap-1.5 rounded-lg bg-[#f59e0b]/16 border border-[#f59e0b]/30 px-2.5 py-2 text-[11px] font-medium text-[#fde68a] hover:bg-[#f59e0b]/25 transition-colors cursor-pointer whitespace-nowrap"
          >
            <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Request Revision</span>
          </button>

          <button
            type="button"
            onClick={() => onTogglePause(agent.id)}
            className="flex items-center justify-center gap-1.5 rounded-lg border border-white/12 bg-white/[0.04] px-2.5 py-2 text-[11px] font-medium text-[#e5ddd4] hover:bg-white/10 transition-colors cursor-pointer whitespace-nowrap"
          >
            {isPaused ? (
              <>
                <PlayCircle className="w-3.5 h-3.5 text-[#2dd4bf]" aria-hidden="true" />
                <span>Resume</span>
              </>
            ) : (
              <>
                <PauseCircle className="w-3.5 h-3.5 text-[#c8beb3]" aria-hidden="true" />
                <span>Pause</span>
              </>
            )}
          </button>

          <button
            type="button"
            onClick={() => onPingParent(agent.id)}
            disabled={!agent.parentId}
            className="flex items-center justify-center gap-1.5 rounded-lg border border-white/12 bg-white/[0.04] px-2.5 py-2 text-[11px] font-medium text-[#e5ddd4] hover:bg-white/10 transition-colors cursor-pointer whitespace-nowrap disabled:opacity-40 disabled:cursor-not-allowed"
          >
            <Radio className="w-3.5 h-3.5 text-[#f5b78d]" aria-hidden="true" />
            <span>{parentName ? `Ping ${parentName.split('-')[0]}` : 'Root Node'}</span>
          </button>
        </div>

        {/* Mini Activity Feed */}
        <div>
          <div className="text-[11px] font-medium text-[#b5aba0] mb-1.5">
            Activity Log
          </div>
          <div className="space-y-1.5">
            {agent.activity.slice(-5).reverse().map((entry) => (
              <div
                key={entry.id}
                className="rounded-lg bg-white/[0.03] px-2.5 py-1.5 text-[11px] leading-relaxed"
              >
                <div className="flex items-center justify-between text-[10px] text-[#9b9187] mb-0.5">
                  <span className="capitalize">
                    {entry.kind === 'user' ? 'You' : entry.kind === 'pulse' ? 'Neural Pulse' : entry.kind}
                  </span>
                  <span className="font-mono tabular-nums">{entry.timestamp}</span>
                </div>
                <p className="text-[#e2dad1]">{entry.text}</p>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Quick Command Input Bar */}
      <form
        onSubmit={handleSubmit}
        className="border-t border-white/10 p-3 flex items-center gap-2"
      >
        <input
          ref={commandInputRef}
          type="text"
          value={command}
          onChange={(e) => setCommand(e.target.value)}
          placeholder={`Instruct ${agent.name}...`}
          aria-label={`Send instruction to ${agent.name}`}
          className="flex-1 min-w-0 rounded-xl border border-white/12 bg-black/30 px-3 py-2 text-xs text-[#f5efe8] placeholder:text-[#8f857b] focus:outline-none focus:border-[#f5b78d]/60"
        />
        <button
          type="submit"
          aria-label="Send instruction"
          disabled={!command.trim()}
          className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-[#f5b78d] text-[#1a1621] hover:bg-[#ffcca6] transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
        >
          <Send className="w-3.5 h-3.5" aria-hidden="true" />
        </button>
      </form>
    </aside>
  );
};
