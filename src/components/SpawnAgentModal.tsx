import React, { useState } from 'react';
import { X } from 'lucide-react';
import type { AgentNode, SpawnAgentInput } from '../types/agent';
import { validateSpawnInput } from '../utils/agentLogic';

interface SpawnAgentModalProps {
  isOpen: boolean;
  existingAgents: AgentNode[];
  onClose: () => void;
  onSpawn: (input: SpawnAgentInput) => void;
}

export const SpawnAgentModal: React.FC<SpawnAgentModalProps> = ({
  isOpen,
  existingAgents,
  onClose,
  onSpawn,
}) => {
  const [name, setName] = useState('');
  const [role, setRole] = useState('');
  const [parentId, setParentId] = useState('claude-core');
  const [initialTask, setInitialTask] = useState('');
  const [buildUrl, setBuildUrl] = useState('');
  const [errors, setErrors] = useState<Partial<Record<keyof SpawnAgentInput, string>>>({});

  if (!isOpen) return null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const input: SpawnAgentInput = {
      name,
      role,
      parentId,
      initialTask,
      buildUrl: buildUrl.trim() || undefined,
    };
    const result = validateSpawnInput(input, existingAgents);
    if (!result.valid) {
      setErrors(result.errors);
      return;
    }
    onSpawn(input);
    setName('');
    setRole('');
    setInitialTask('');
    setBuildUrl('');
    setErrors({});
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4"
      role="presentation"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="spawn-agent-title"
        className="koyo-panel koyo-enter w-full max-w-md rounded-2xl p-5"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between mb-4">
          <div>
            <h2
              id="spawn-agent-title"
              className="font-display text-lg font-semibold text-[#f7efe6]"
            >
              Spawn Sub-Agent
            </h2>
            <p className="text-xs text-[#afa59b]">
              Add a new artisan node and neural link to the town.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close spawn sub-agent modal"
            className="flex h-8 w-8 items-center justify-center rounded-lg text-[#cfc5ba] hover:bg-white/10 transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-3.5" noValidate>
          <div>
            <label htmlFor="spawn-name" className="block text-xs font-medium text-[#dfd6cc] mb-1">
              Agent Name
            </label>
            <input
              id="spawn-name"
              type="text"
              value={name}
              onChange={(e) => {
                setName(e.target.value);
                if (errors.name) setErrors((prev) => ({ ...prev, name: undefined }));
              }}
              placeholder="e.g. design-critic"
              className="w-full rounded-xl border border-white/14 bg-black/35 px-3 py-2 text-xs text-[#f5efe8] placeholder:text-[#867c72] focus:outline-none focus:border-[#f5b78d]"
            />
            {errors.name && (
              <p className="mt-1 text-[11px] text-[#f87171]">{errors.name}</p>
            )}
          </div>

          <div>
            <label htmlFor="spawn-role" className="block text-xs font-medium text-[#dfd6cc] mb-1">
              Role
            </label>
            <input
              id="spawn-role"
              type="text"
              value={role}
              onChange={(e) => {
                setRole(e.target.value);
                if (errors.role) setErrors((prev) => ({ ...prev, role: undefined }));
              }}
              placeholder="e.g. Interface & Clarity Review"
              className="w-full rounded-xl border border-white/14 bg-black/35 px-3 py-2 text-xs text-[#f5efe8] placeholder:text-[#867c72] focus:outline-none focus:border-[#f5b78d]"
            />
            {errors.role && (
              <p className="mt-1 text-[11px] text-[#f87171]">{errors.role}</p>
            )}
          </div>

          <div>
            <label htmlFor="spawn-parent" className="block text-xs font-medium text-[#dfd6cc] mb-1">
              Parent Neural Link
            </label>
            <select
              id="spawn-parent"
              value={parentId}
              onChange={(e) => setParentId(e.target.value)}
              className="w-full rounded-xl border border-white/14 bg-[#181622] px-3 py-2 text-xs text-[#f5efe8] focus:outline-none focus:border-[#f5b78d]"
            >
              {existingAgents.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name} ({a.role})
                </option>
              ))}
            </select>
            {errors.parentId && (
              <p className="mt-1 text-[11px] text-[#f87171]">{errors.parentId}</p>
            )}
          </div>

          <div>
            <label htmlFor="spawn-task" className="block text-xs font-medium text-[#dfd6cc] mb-1">
              Initial Task
            </label>
            <textarea
              id="spawn-task"
              rows={2}
              value={initialTask}
              onChange={(e) => {
                setInitialTask(e.target.value);
                if (errors.initialTask)
                  setErrors((prev) => ({ ...prev, initialTask: undefined }));
              }}
              placeholder="Describe the first objective for this agent..."
              className="w-full rounded-xl border border-white/14 bg-black/35 px-3 py-2 text-xs text-[#f5efe8] placeholder:text-[#867c72] focus:outline-none focus:border-[#f5b78d] resize-none"
            />
            {errors.initialTask && (
              <p className="mt-1 text-[11px] text-[#f87171]">{errors.initialTask}</p>
            )}
          </div>

          <div>
            <label htmlFor="spawn-build-url" className="block text-xs font-medium text-[#dfd6cc] mb-1">
              Build / Local Preview URL <span className="text-[#948a80] font-normal">(optional)</span>
            </label>
            <input
              id="spawn-build-url"
              type="text"
              value={buildUrl}
              onChange={(e) => {
                setBuildUrl(e.target.value);
                if (errors.buildUrl)
                  setErrors((prev) => ({ ...prev, buildUrl: undefined }));
              }}
              placeholder="e.g. http://localhost:5173"
              className="w-full rounded-xl border border-white/14 bg-black/35 px-3 py-2 text-xs text-[#f5efe8] placeholder:text-[#867c72] focus:outline-none focus:border-[#f5b78d]"
            />
            {errors.buildUrl && (
              <p className="mt-1 text-[11px] text-[#f87171]">{errors.buildUrl}</p>
            )}
          </div>

          <div className="flex items-center justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl border border-white/12 px-3.5 py-2 text-xs font-medium text-[#d8cec4] hover:bg-white/10 transition-colors cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="rounded-xl bg-[#f5b78d] px-4 py-2 text-xs font-semibold text-[#1a1621] hover:bg-[#ffcca6] transition-colors cursor-pointer"
            >
              Add to Sanctuary
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
