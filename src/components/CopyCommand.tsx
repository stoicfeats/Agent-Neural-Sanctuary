import React, { useState } from 'react';
import { Check, Copy } from 'lucide-react';

export const CopyCommand: React.FC<{ command: string; label?: string }> = ({
  command,
  label = 'Copy command',
}) => {
  const [state, setState] = useState<'idle' | 'copied' | 'failed'>('idle');
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(command);
      setState('copied');
    } catch {
      setState('failed');
    }
    window.setTimeout(() => setState('idle'), 1600);
  };
  return (
    <button
      type="button"
      onClick={() => void copy()}
      title={command}
      className="flex items-center justify-center gap-1.5 rounded-lg border border-[#2dd4bf]/35 bg-[#2dd4bf]/16 px-2.5 py-1.5 text-[11px] font-medium text-[#99f6e4] hover:bg-[#2dd4bf]/26 transition-colors cursor-pointer whitespace-nowrap"
    >
      {state === 'copied' ? (
        <Check className="w-3 h-3" aria-hidden="true" />
      ) : (
        <Copy className="w-3 h-3" aria-hidden="true" />
      )}
      <span aria-live="polite">
        {state === 'copied' ? 'Copied' : state === 'failed' ? 'Copy failed' : label}
      </span>
    </button>
  );
};
