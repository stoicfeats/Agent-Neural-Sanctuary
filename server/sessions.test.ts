import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { placeInTown } from '../src/utils/town';
import { BridgeAgents } from './bridge';
import { type CliSession, createSessionSource, sessionStatus } from './sessions';

const uuid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const base = { cwd: '/work/shop', kind: 'background' };

test('maps documented session states to town statuses', () => {
  const status = (s: Partial<CliSession>, error?: string) =>
    sessionStatus({ ...base, ...s }, error).status;
  assert.equal(status({ status: 'busy', state: 'working' }), 'working');
  assert.equal(status({ status: 'waiting', waitingFor: 'permission prompt' }), 'needs_review');
  assert.equal(status({ state: 'blocked' }), 'needs_review');
  assert.equal(status({ state: 'failed' }), 'blocked');
  assert.equal(status({ state: 'done', status: 'idle' }), 'completed');
  assert.equal(status({ kind: 'interactive', status: 'idle' }), 'idle');
  assert.equal(status({ kind: 'interactive', status: 'idle' }, 'Not signed in'), 'blocked');
});

function fixture() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'koyo-'));
  const project = path.join(dir, 'projects', '-work-shop');
  fs.mkdirSync(project, { recursive: true });
  const write = (file: string, entries: object[], age = 0) => {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    const timestamp = new Date(Date.now() - age).toISOString();
    fs.writeFileSync(
      file,
      entries.map((e) => `${JSON.stringify({ timestamp, cwd: '/work/my shop', ...e })}\n`).join(''),
    );
  };
  const prompt = (content: string) => ({ type: 'user', message: { content } });
  return { dir, project, write, prompt };
}

test('merges live sessions, running subagents and recently closed sessions', async () => {
  const { dir, project, write, prompt } = fixture();
  write(path.join(project, `${uuid(1)}.jsonl`), [prompt('Build checkout')]);
  write(
    path.join(project, uuid(1), 'subagents', 'agent-abc.jsonl'),
    [prompt('Look for bugs')],
    5000,
  );
  fs.writeFileSync(
    path.join(project, uuid(1), 'subagents', 'agent-abc.meta.json'),
    JSON.stringify({ agentType: 'Explore', description: 'Find bugs' }),
  );
  write(path.join(project, `${uuid(2)}.jsonl`), [prompt('Old question')]);
  write(path.join(project, `${uuid(3)}.jsonl`), [prompt('Ancient')]);
  const old = Date.now() / 1000 - 3 * 86400;
  fs.utimesSync(path.join(project, `${uuid(3)}.jsonl`), old, old);

  const snapshot = await createSessionSource({
    configDir: dir,
    recentHours: 24,
    dailyBudget: null,
    listSessions: async () => [
      {
        ...base,
        sessionId: uuid(1),
        id: 'aa11',
        pid: 1,
        status: 'busy',
        state: 'working',
        name: 'checkout',
      },
      {
        cwd: '/work/blog',
        kind: 'interactive',
        pid: 2,
        status: 'waiting',
        waitingFor: 'permission prompt',
        sessionId: uuid(9),
      },
    ],
  })();
  fs.rmSync(dir, { recursive: true });

  assert.deepEqual(
    snapshot.agents.map((a) => [a.name, a.status, a.kind]),
    [
      ['blog', 'needs_review', 'interactive'],
      ['checkout', 'working', 'background'],
      ['Find bugs', 'working', 'subagent'],
      ['Old question', 'completed', 'closed'],
    ],
  );
  assert.equal(snapshot.agents[1].command, 'claude attach aa11');
  assert.equal(snapshot.agents[3].command, `cd '/work/my shop' && claude --resume ${uuid(2)}`);
});

test('still shows recent sessions, with a warning, when the claude command fails', async () => {
  const { dir, project, write, prompt } = fixture();
  write(path.join(project, `${uuid(2)}.jsonl`), [prompt('Old question')]);
  const snapshot = await createSessionSource({
    configDir: dir,
    recentHours: 24,
    dailyBudget: null,
    listSessions: () => Promise.reject(new Error('no claude')),
  })();
  fs.rmSync(dir, { recursive: true });
  assert.equal(snapshot.warning, 'no claude');
  assert.equal(snapshot.agents.length, 1);
});

test('reported agents are validated and cannot replace the hub', () => {
  const bridge = new BridgeAgents();
  assert.equal(bridge.upsert({}), null);
  assert.equal(bridge.upsert({ id: 'claude-core' }), null);
  assert.equal(bridge.upsert({ id: 'x', status: 'nope', progress: 400 })?.progress, 100);
  assert.equal(bridge.list(Date.now() + 13 * 3_600_000).length, 0);
});

test('agents keep their place in town and never share one', () => {
  const agent = (id: string) => ({
    id,
    parentId: null,
    name: id,
    role: '',
    status: 'idle' as const,
    progress: null,
    currentTask: '',
    subtasks: [],
    activity: [],
  });
  const spots = new Map();
  const first = placeInTown(['a', 'b', 'c'].map(agent), spots).agents;
  const many = placeInTown(['c', 'a', ...'defghijklmno'].map(agent), spots).agents;
  assert.deepEqual(
    many.find((a) => a.id === 'c')?.position,
    first.find((a) => a.id === 'c')?.position,
  );
  assert.equal(new Set(many.map((a) => a.position.join())).size, many.length);
});
