import React, { useState } from 'react';
import { Check, Copy, Download, RefreshCw, Terminal, X } from 'lucide-react';
import type { ClaudeUsageSnapshot } from '../types/agent';
import { formatTokenCount } from '../utils/agentLogic';

interface ConnectExportModalProps {
  isOpen: boolean;
  claudeUsage: ClaudeUsageSnapshot;
  bridgeMode: 'live' | 'local-demo';
  lastSync: string | null;
  syncedAgentCount: number;
  onClose: () => void;
  onRefreshBridge: () => void;
}

const LOCAL_SETUP_SNIPPET = `unzip koyo-agent-sanctuary.zip -d koyo-sanctuary
cd koyo-sanctuary
npm install
cp .env.example .env
# Add ANTHROPIC_API_KEY=... inside .env
npm run dev`;

const HOOK_SNIPPET = `curl -X POST http://localhost:3000/api/bridge/agents \\
  -H "Content-Type: application/json" \\
  -d '{
    "id": "code-architect",
    "name": "code-architect",
    "status": "working",
    "progress": 75,
    "currentTask": "Implementing API route",
    "buildUrl": "http://localhost:5173"
  }'`;

export const ConnectExportModal: React.FC<ConnectExportModalProps> = ({
  isOpen,
  claudeUsage,
  bridgeMode,
  lastSync,
  syncedAgentCount,
  onClose,
  onRefreshBridge,
}) => {
  const [copiedId, setCopiedId] = useState<'setup' | 'hook' | null>(null);

  if (!isOpen) return null;

  const copyText = (id: 'setup' | 'hook', text: string) => {
    void navigator.clipboard?.writeText(text);
    setCopiedId(id);
    window.setTimeout(() => setCopiedId(null), 1600);
  };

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
        className="koyo-panel koyo-enter flex max-h-[86vh] w-full max-w-2xl flex-col rounded-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3 border-b border-white/10 px-5 py-4">
          <div>
            <h2
              id="connect-modal-title"
              className="font-display text-xl font-semibold text-[#f7efe6]"
            >
              Run Locally & Connect Claude
            </h2>
            <p className="text-xs text-[#afa59b]">
              Download the full source package and connect your local Claude agents securely via server env vars.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close connect and download modal"
            className="flex h-8 w-8 items-center justify-center rounded-lg text-[#cfc5ba] hover:bg-white/10 transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        <div className="koyo-scroll flex-1 overflow-y-auto px-5 py-4 space-y-5">
          {/* Live Bridge Status + One-Click ZIP Download */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="rounded-xl border border-white/10 bg-white/[0.03] p-4">
              <div className="flex items-center justify-between mb-1.5">
                <span className="text-xs font-medium text-[#d8cec4]">
                  Claude Bridge Status
                </span>
                <button
                  type="button"
                  onClick={onRefreshBridge}
                  aria-label="Refresh Claude bridge status"
                  className="text-[#cfc5ba] hover:text-white cursor-pointer"
                >
                  <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
                </button>
              </div>
              <div className="flex items-center gap-2 text-sm font-semibold text-[#f7efe6] mb-1">
                <span
                  className="h-2 w-2 rounded-full"
                  style={{ backgroundColor: bridgeMode === 'live' ? '#4ade80' : '#f59e0b' }}
                  aria-hidden="true"
                />
                <span>
                  {bridgeMode === 'live' ? 'Connected to Claude' : 'Ready for Local Key'}
                </span>
              </div>
              <p className="text-[11px] text-[#a99f95] leading-relaxed">
                Model: {claudeUsage.model} · Synced hooks: {syncedAgentCount}
                {lastSync ? ` · Last sync ${new Date(lastSync).toLocaleTimeString()}` : ''}
              </p>
              <p className="text-[11px] text-[#86efac] mt-1 font-mono tabular-nums">
                {claudeUsage.remainingPct}% left ({formatTokenCount(claudeUsage.remainingTokens)} tokens)
              </p>
            </div>

            <div className="flex flex-col justify-between rounded-xl border border-[#f5b78d]/25 bg-[#f5b78d]/[0.06] p-4">
              <div>
                <div className="text-xs font-semibold text-[#ffd8bc] mb-1">
                  Download Complete Source
                </div>
                <p className="text-[11px] text-[#d6c9bd] leading-relaxed mb-3">
                  Includes the React 3D town, Express Claude bridge (<span className="font-mono text-[#ffd8bc]">server.ts</span>), example hook script, and setup guide. Secrets are never bundled.
                </p>
              </div>
              <a
                href="/api/export-source"
                download="koyo-agent-sanctuary.zip"
                className="inline-flex items-center justify-center gap-2 rounded-xl bg-[#f5b78d] px-3.5 py-2 text-xs font-semibold text-[#1a1621] hover:bg-[#ffcca6] transition-colors whitespace-nowrap"
              >
                <Download className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Download Source (.zip)</span>
              </a>
            </div>
          </div>

          {/* Step 1: Run Locally */}
          <div>
            <div className="flex items-center justify-between mb-1.5">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-[#efe6dc]">
                <Terminal className="w-3.5 h-3.5 text-[#f5b78d]" aria-hidden="true" />
                <span>1. Run Locally & Connect Your API Key</span>
              </div>
              <button
                type="button"
                onClick={() => copyText('setup', LOCAL_SETUP_SNIPPET)}
                className="flex items-center gap-1 text-[11px] text-[#cfc5ba] hover:text-white cursor-pointer"
              >
                {copiedId === 'setup' ? (
                  <Check className="w-3 h-3 text-[#4ade80]" aria-hidden="true" />
                ) : (
                  <Copy className="w-3 h-3" aria-hidden="true" />
                )}
                <span>{copiedId === 'setup' ? 'Copied' : 'Copy'}</span>
              </button>
            </div>
            <pre className="overflow-x-auto rounded-xl border border-white/10 bg-black/40 p-3 font-mono text-[11px] leading-relaxed text-[#e5ddd4]">
              {LOCAL_SETUP_SNIPPET}
            </pre>
            <p className="mt-1.5 text-[11px] text-[#a69c92]">
              Your Anthropic key stays strictly on the local Express server inside <span className="font-mono text-[#dfd6cc]">.env</span> and is never sent to the browser.
            </p>
          </div>

          {/* Step 2: Stream Live Sub-Agents */}
          <div>
            <div className="flex items-center justify-between mb-1.5">
              <span className="text-xs font-semibold text-[#efe6dc]">
                2. Stream Running Sub-Agents & Local Build Links
              </span>
              <button
                type="button"
                onClick={() => copyText('hook', HOOK_SNIPPET)}
                className="flex items-center gap-1 text-[11px] text-[#cfc5ba] hover:text-white cursor-pointer"
              >
                {copiedId === 'hook' ? (
                  <Check className="w-3 h-3 text-[#4ade80]" aria-hidden="true" />
                ) : (
                  <Copy className="w-3 h-3" aria-hidden="true" />
                )}
                <span>{copiedId === 'hook' ? 'Copied' : 'Copy'}</span>
              </button>
            </div>
            <pre className="overflow-x-auto rounded-xl border border-white/10 bg-black/40 p-3 font-mono text-[11px] leading-relaxed text-[#e5ddd4]">
              {HOOK_SNIPPET}
            </pre>
          </div>
        </div>
      </div>
    </div>
  );
};
