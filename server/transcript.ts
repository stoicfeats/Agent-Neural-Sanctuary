import fs from 'node:fs';

/**
 * Reads Claude Code session transcripts (JSONL). The format is internal to
 * Claude Code and can change, so every field is optional here: a line this
 * parser does not understand is skipped, never fatal.
 */

export interface TranscriptTask {
  id: string;
  label: string;
  done: boolean;
}

export interface TranscriptEvent {
  at: string;
  kind: 'user' | 'agent' | 'system';
  text: string;
}

export interface DayTokens {
  input: number;
  output: number;
  cacheRead: number;
}

export interface TranscriptSummary {
  sessionId?: string;
  cwd?: string;
  branch?: string;
  title?: string;
  firstPrompt?: string;
  lastPrompt?: string;
  lastText?: string;
  model?: string;
  lastAt?: string;
  /** The last assistant message ended its turn. */
  turnEnded: boolean;
  /** Set when the last assistant message is an API or sign-in error. */
  error?: string;
  tasks: TranscriptTask[];
  events: TranscriptEvent[];
  tokensByDay: Record<string, DayTokens>;
}

const MAX_EVENTS = 8;
const CHUNK = 1 << 20;

const SECRET_PATTERNS = [
  /sk-ant-[\w-]{8,}/g,
  /\bsk-[\w-]{20,}/g,
  /\bAIza[\w-]{30,}/g,
  /\bgh[pousr]_\w{20,}/g,
  /\bgithub_pat_\w{20,}/g,
  /\bAKIA[0-9A-Z]{16}\b/g,
  /\bxox[abprs]-[\w-]{10,}/g,
  /\beyJ[\w-]{10,}\.[\w-]{10,}\.[\w-]*/g,
];

export function clip(text: string, max = 280): string {
  let clean = text;
  for (const pattern of SECRET_PATTERNS) clean = clean.replace(pattern, '[hidden key]');
  clean = clean.replace(/\s+/g, ' ').trim();
  return clean.length > max ? `${clean.slice(0, max - 1)}…` : clean;
}

export function localDay(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

type Json = Record<string, unknown>;
const isObject = (v: unknown): v is Json =>
  typeof v === 'object' && v !== null && !Array.isArray(v);
const str = (v: unknown): string | undefined => (typeof v === 'string' && v ? v : undefined);
const num = (v: unknown): number => (typeof v === 'number' && Number.isFinite(v) ? v : 0);

function describeTool(name: string, input: Json): string {
  const detail =
    str(input.description) ??
    str(input.file_path)?.split(/[\\/]/).pop() ??
    str(input.pattern) ??
    str(input.command) ??
    str(input.url) ??
    str(input.query);
  return clip(detail ? `${name}: ${detail}` : name, 160);
}

export class TranscriptParser {
  readonly summary: TranscriptSummary = {
    turnEnded: false,
    tasks: [],
    events: [],
    tokensByDay: {},
  };
  private pendingTasks = new Map<string, TranscriptTask>();
  private taskCount = 0;
  private lastMessage: { id: string; day: string; tokens: DayTokens } | null = null;

  parseLine(line: string): void {
    if (!line.trim()) return;
    let entry: unknown;
    try {
      entry = JSON.parse(line);
    } catch {
      return;
    }
    if (!isObject(entry)) return;
    const s = this.summary;
    s.sessionId ??= str(entry.sessionId);
    s.cwd = str(entry.cwd) ?? s.cwd;
    const branch = str(entry.gitBranch);
    if (branch && branch !== 'HEAD') s.branch = branch;
    if (entry.type === 'custom-title') s.title = str(entry.customTitle) ?? s.title;
    if (entry.type === 'ai-title') s.title ??= str(entry.aiTitle);
    if (entry.type === 'user') this.onUser(entry);
    if (entry.type === 'assistant') this.onAssistant(entry);
  }

  private addEvent(at: string, kind: TranscriptEvent['kind'], text: string): void {
    if (!text) return;
    this.summary.events.push({ at, kind, text });
    if (this.summary.events.length > MAX_EVENTS) this.summary.events.shift();
  }

  private onUser(entry: Json): void {
    if (!isObject(entry.message)) return;
    const at = str(entry.timestamp) ?? '';
    if (at) this.summary.lastAt = at;
    this.summary.turnEnded = false;

    const content = entry.message.content;
    const blocks = Array.isArray(content) ? content.filter(isObject) : [];
    for (const block of blocks) {
      if (block.type === 'tool_result') this.onToolResult(str(block.tool_use_id), entry);
    }
    if (entry.isMeta === true || blocks.some((b) => b.type === 'tool_result')) return;

    const raw =
      typeof content === 'string'
        ? content
        : blocks.map((b) => (b.type === 'text' ? (str(b.text) ?? '') : '')).join(' ');
    // Skip slash-command wrappers and injected notices, which start with a tag.
    if (!raw.trim() || raw.trimStart().startsWith('<')) return;
    if (raw.startsWith('[Request interrupted')) {
      this.summary.turnEnded = true;
      this.addEvent(at, 'system', 'Interrupted.');
      return;
    }
    const text = clip(raw);
    this.summary.firstPrompt ??= text;
    this.summary.lastPrompt = text;
    this.summary.error = undefined;
    this.addEvent(at, 'user', text);
  }

  private onToolResult(toolUseId: string | undefined, entry: Json): void {
    const task = toolUseId ? this.pendingTasks.get(toolUseId) : undefined;
    if (!toolUseId || !task) return;
    this.pendingTasks.delete(toolUseId);
    const result = isObject(entry.toolUseResult) ? entry.toolUseResult : {};
    const created = isObject(result.task) ? result.task : {};
    this.taskCount += 1;
    task.id = str(created.id) ?? String(this.taskCount);
    this.summary.tasks.push(task);
  }

  private onAssistant(entry: Json): void {
    const message = entry.message;
    if (!isObject(message)) return;
    const s = this.summary;
    const at = str(entry.timestamp) ?? '';
    if (at) s.lastAt = at;
    const model = str(message.model);
    if (model && model !== '<synthetic>') s.model = model;
    s.turnEnded = message.stop_reason === 'end_turn' || message.stop_reason === 'stop_sequence';

    const blocks = Array.isArray(message.content) ? message.content.filter(isObject) : [];
    let text = '';
    for (const block of blocks) {
      if (block.type === 'text') text = clip(str(block.text) ?? '');
      if (block.type === 'tool_use') this.onToolUse(block, at);
    }
    if (text) {
      s.lastText = text;
      this.addEvent(at, 'agent', text);
    }
    s.error =
      entry.isApiErrorMessage === true ? text || 'Claude Code reported an API error.' : undefined;
    this.countTokens(message, at);
  }

  private onToolUse(block: Json, at: string): void {
    const name = str(block.name) ?? 'Tool';
    const input = isObject(block.input) ? block.input : {};
    const s = this.summary;
    if (name === 'TodoWrite' && Array.isArray(input.todos)) {
      s.tasks = input.todos.filter(isObject).map((todo, i) => ({
        id: String(i + 1),
        label: clip(str(todo.content) ?? 'Untitled step', 160),
        done: todo.status === 'completed',
      }));
      return;
    }
    if (name === 'TaskCreate') {
      const label = clip(str(input.subject) ?? 'Untitled step', 160);
      this.pendingTasks.set(str(block.id) ?? '', { id: '', label, done: false });
      return;
    }
    if (name === 'TaskUpdate') {
      const id = String(input.taskId ?? '');
      if (input.status === 'deleted') s.tasks = s.tasks.filter((t) => t.id !== id);
      const task = s.tasks.find((t) => t.id === id);
      if (task && input.status !== undefined) task.done = input.status === 'completed';
      return;
    }
    this.addEvent(at, 'system', describeTool(name, input));
  }

  /** One message is logged over several lines that repeat its usage; count it once. */
  private countTokens(message: Json, at: string): void {
    const usage = message.usage;
    const id = str(message.id);
    const when = new Date(at);
    if (!isObject(usage) || !id || Number.isNaN(when.getTime())) return;
    const day = localDay(when);
    const tokens: DayTokens = {
      input: num(usage.input_tokens) + num(usage.cache_creation_input_tokens),
      output: num(usage.output_tokens),
      cacheRead: num(usage.cache_read_input_tokens),
    };
    const add = (d: string, t: DayTokens, sign: 1 | -1) => {
      const total = (this.summary.tokensByDay[d] ??= { input: 0, output: 0, cacheRead: 0 });
      total.input += sign * t.input;
      total.output += sign * t.output;
      total.cacheRead += sign * t.cacheRead;
    };
    if (this.lastMessage?.id === id) add(this.lastMessage.day, this.lastMessage.tokens, -1);
    add(day, tokens, 1);
    this.lastMessage = { id, day, tokens };
  }
}

interface CachedFile {
  offset: number;
  rest: Buffer;
  parser: TranscriptParser;
}

/** Keeps a parser per file so each refresh reads only what was appended. */
export class TranscriptCache {
  private files = new Map<string, CachedFile>();
  private reading = new Map<string, Promise<TranscriptSummary>>();

  read(file: string): Promise<TranscriptSummary> {
    const running = this.reading.get(file);
    if (running) return running;
    const next = this.readNew(file).finally(() => this.reading.delete(file));
    this.reading.set(file, next);
    return next;
  }

  /** Forgets files that are no longer shown. */
  keepOnly(paths: Set<string>): void {
    for (const file of this.files.keys()) if (!paths.has(file)) this.files.delete(file);
  }

  private async readNew(file: string): Promise<TranscriptSummary> {
    const handle = await fs.promises.open(file, 'r');
    try {
      const { size } = await handle.stat();
      let cached = this.files.get(file);
      if (!cached || size < cached.offset) {
        cached = { offset: 0, rest: Buffer.alloc(0), parser: new TranscriptParser() };
        this.files.set(file, cached);
      }
      const buffer = Buffer.alloc(Math.min(CHUNK, Math.max(1, size - cached.offset)));
      while (cached.offset < size) {
        const { bytesRead } = await handle.read(buffer, 0, buffer.length, cached.offset);
        if (bytesRead === 0) break;
        cached.offset += bytesRead;
        const data = Buffer.concat([cached.rest, buffer.subarray(0, bytesRead)]);
        const end = data.lastIndexOf(10);
        if (end >= 0) {
          for (const line of data.toString('utf8', 0, end).split('\n'))
            cached.parser.parseLine(line);
        }
        cached.rest = Buffer.from(data.subarray(end + 1));
      }
      return cached.parser.summary;
    } finally {
      await handle.close();
    }
  }
}
