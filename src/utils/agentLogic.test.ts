import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeProgressFromSubtasks,
  filterAgentsByQueueTab,
  formatTokenCount,
  getConnectedAgentIds,
  groupAgentsByPriority,
  pickSpawnPosition,
  sanitizeBuildUrl,
  stepSimulation,
  summarizeStatuses,
  validateSpawnInput,
} from './agentLogic';
import { INITIAL_AGENTS, INITIAL_LINKS } from '../data/initialAgents';

test('computeProgressFromSubtasks handles empty and partial lists', () => {
  assert.equal(computeProgressFromSubtasks([]), 0);
  assert.equal(
    computeProgressFromSubtasks([
      { id: '1', label: 'a', done: true },
      { id: '2', label: 'b', done: false },
      { id: '3', label: 'c', done: true },
      { id: '4', label: 'd', done: false },
    ]),
    50,
  );
  assert.equal(
    computeProgressFromSubtasks([
      { id: '1', label: 'a', done: true },
      { id: '2', label: 'b', done: true },
    ]),
    100,
  );
});

test('summarizeStatuses counts initial sanctuary agents accurately', () => {
  const summary = summarizeStatuses(INITIAL_AGENTS);
  assert.equal(summary.working, 3); // claude-core, project-mini, code-architect
  assert.equal(summary.needs_review, 1); // second-brain-distiller
  assert.equal(summary.blocked, 1); // qa-evaluator
  assert.equal(summary.idle, 1); // learning-tutor
  assert.equal(summary.completed, 1); // research-scout
  assert.equal(summary.calmCount, 2);
});

test('groupAgentsByPriority surfaces needs_review and blocked first', () => {
  const grouped = groupAgentsByPriority(INITIAL_AGENTS);
  assert.equal(grouped[0].status, 'needs_review');
  assert.equal(grouped[1].status, 'blocked');
  assert.equal(grouped[2].status, 'working');
});

test('getConnectedAgentIds finds hierarchy and peer links', () => {
  const connected = getConnectedAgentIds('second-brain-distiller', INITIAL_LINKS);
  assert.equal(connected.has('second-brain-distiller'), true);
  assert.equal(connected.has('claude-core'), true);
  assert.equal(connected.has('research-scout'), true);
  assert.equal(connected.has('learning-tutor'), true);
  assert.equal(connected.has('code-architect'), false);
});

test('validateSpawnInput rejects empty and duplicate names and accepts valid input', () => {
  const invalid = validateSpawnInput(
    { name: '', role: '', parentId: 'missing', initialTask: '' },
    INITIAL_AGENTS,
  );
  assert.equal(invalid.valid, false);
  assert.ok(invalid.errors.name);
  assert.ok(invalid.errors.role);
  assert.ok(invalid.errors.parentId);
  assert.ok(invalid.errors.initialTask);

  const dup = validateSpawnInput(
    {
      name: 'project-mini',
      role: 'Prototype',
      parentId: 'claude-core',
      initialTask: 'Build view',
    },
    INITIAL_AGENTS,
  );
  assert.equal(dup.valid, false);
  assert.ok(dup.errors.name);

  const valid = validateSpawnInput(
    {
      name: 'design-critic',
      role: 'UX Review',
      parentId: 'claude-core',
      initialTask: 'Audit spacing and hierarchy',
    },
    INITIAL_AGENTS,
  );
  assert.equal(valid.valid, true);
});

test('pickSpawnPosition avoids overlapping existing agents', () => {
  const spawned = pickSpawnPosition(INITIAL_AGENTS, 0);
  for (const agent of INITIAL_AGENTS) {
    const dx = agent.position[0] - spawned.position[0];
    const dz = agent.position[2] - spawned.position[2];
    assert.ok(Math.hypot(dx, dz) > 3.0, `Spawn overlapped ${agent.id}`);
  }
});

test('stepSimulation advances working agent progress and emits pulse', () => {
  const { nextAgents, pulse } = stepSimulation(INITIAL_AGENTS, () => 0.1, '10:00');
  const changed = nextAgents.find((a, i) => a.progress !== INITIAL_AGENTS[i].progress);
  assert.ok(changed, 'Expected one working agent to advance progress');
  assert.ok(pulse, 'Expected a pulse back to parent');
});

test('sanitizeBuildUrl allows http/https local URLs and blocks unsafe schemes', () => {
  assert.equal(sanitizeBuildUrl('http://localhost:5173'), 'http://localhost:5173/');
  assert.equal(sanitizeBuildUrl('https://example.com/app'), 'https://example.com/app');
  assert.equal(sanitizeBuildUrl('javascript:alert(1)'), null);
  assert.equal(sanitizeBuildUrl('data:text/html,hi'), null);
  assert.equal(sanitizeBuildUrl('not-a-url'), null);
  assert.equal(sanitizeBuildUrl(''), null);
});

test('formatTokenCount formats compact human-readable token counts', () => {
  assert.equal(formatTokenCount(850), '850');
  assert.equal(formatTokenCount(48200), '48.2k');
  assert.equal(formatTokenCount(151800), '151.8k');
  assert.equal(formatTokenCount(1250000), '1.3M');
});

test('filterAgentsByQueueTab groups running, waiting, and done agents cleanly', () => {
  assert.equal(filterAgentsByQueueTab(INITIAL_AGENTS, 'all').length, INITIAL_AGENTS.length);
  assert.equal(filterAgentsByQueueTab(INITIAL_AGENTS, 'running').length, 3);
  assert.equal(filterAgentsByQueueTab(INITIAL_AGENTS, 'waiting').length, 2);
  assert.equal(filterAgentsByQueueTab(INITIAL_AGENTS, 'done').length, 2);
});
