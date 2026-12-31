import React from 'react';
import { RefreshCw, X } from 'lucide-react';
import type { LiveSnapshot } from '../types/agent';
import { formatTokenCount } from '../utils/agentLogic';
import { CopyCommand } from './CopyCommand';

interface ConnectModalProps {
  isOpen: boolean;
  demo: boolean;
  snapshot: LiveSnapshot | null;
  problem: string | null;
  onClose: () => void;
  onRefresh: () => void;
  onToggleDemo: () => void;
}

const REPORT_SNIPPET = `curl -X POST ${window.location.origin}/api/bridge/agents \\
  -H "Content-Type: application/json" \\
  -d '{
    "id": "nightly-build",
    "name": "Nightly build",
    "status": "working",
    "currentTask": "Running the full test suite"
  }'`;

export const ConnectModal: React.FC<ConnectModalProps> = ({
  isOpen,
  demo,
  snapshot,
  problem,
  onClose,
  onRefresh,
  onToggleDemo,
}) => {
  if (!isOpen) return null;
  const usage = snapshot?.usage;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4"
      role="presentation"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="connect-modal-title"
        className="koyo-panel koyo-enter flex max-h-[86vh] w-full max-w-xl flex-col rounded-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3 border-b border-white/10 px-5 py-4">
          <div>
            <h2
              id="connect-modal-title"
              className="font-display text-xl font-semibold text-[#f7efe6]"
            >
              Where this data comes from
            </h2>
            <p className="text-xs text-[#afa59b]">
              Read from Claude Code on this computer. Nothing is sent anywhere.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="flex h-8 w-8 items-center justify-center rounded-lg text-[#cfc5ba] hover:bg-white/10 transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        <div className="koyo-scroll flex-1 overflow-y-auto px-5 py-4 space-y-5 text-xs leading-relaxed text-[#d8cec4]">
          <section className="rounded-xl border border-white/10 bg-white/[0.03] p-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 text-sm font-semibold text-[#f7efe6]">
                <span
                  className="h-2 w-2 rounded-full"
                  style={{ backgroundColor: demo || problem ? '#f59e0b' : '#4ade80' }}
                  aria-hidden="true"
                />
                <span>
                  {demo ? 'Demo town, made-up data' : problem ? 'Not fully connected' : 'Live'}
                </span>
              </div>
              {!demo && (
                <button
                  type="button"
                  onClick={onRefresh}
                  aria-label="Refresh now"
                  className="text-[#cfc5ba] hover:text-white cursor-pointer"
                >
                  <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
                </button>
              )}
            </div>
            {!demo && problem && <p className="mt-1.5 text-[#fbbf24]">{problem}</p>}
            {!demo && usage && (
              <p className="mt-1.5">
                Today: {formatTokenCount(usage.input)} tokens in, {formatTokenCount(usage.output)}{' '}
                out, plus {formatTokenCount(usage.cacheRead)} re-read from cache. This is not your
                plan limit. Run /usage in Claude Code to see that.
              </p>
            )}
            <button
              type="button"
              onClick={onToggleDemo}
              className="mt-3 rounded-lg border border-white/12 bg-white/[0.05] px-3 py-1.5 text-[11px] font-medium text-[#f0e8df] hover:bg-white/12 transition-colors cursor-pointer"
            >
              {demo ? 'Show my real agents' : 'Show the demo town'}
            </button>
          </section>

          <section>
            <h3 className="mb-1 font-semibold text-[#efe6dc]">What appears here</h3>
            <p>
              Claude Code sessions on this computer: ones open in a terminal or editor, background
              sessions, their running subagents, and sessions that closed recently. Cloud sessions
              on claude.ai are not included, because they do not run on this computer.
            </p>
          </section>

          <section>
            <div className="mb-1.5 flex items-center justify-between gap-3">
              <h3 className="font-semibold text-[#efe6dc]">Add an agent from another tool</h3>
              <CopyCommand command={REPORT_SNIPPET} label="Copy" />
            </div>
            <pre className="overflow-x-auto rounded-xl border border-white/10 bg-black/40 p-3 font-mono text-[11px] text-[#e5ddd4]">
              {REPORT_SNIPPET}
            </pre>
          </section>
        </div>
      </div>
    </div>
  );
};
