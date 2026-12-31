import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { clip, localDay, TranscriptCache, TranscriptParser } from './transcript';

const at = '2026-01-05T10:00:00.000Z';
const line = (o: object) => JSON.stringify({ timestamp: at, ...o });
const assistant = (id: string, content: object[], extra: object = {}, usage: object = {}) =>
  line({
    type: 'assistant',
    message: { id, model: 'claude-x', stop_reason: 'tool_use', content, usage, ...extra },
  });

test('keeps real prompts and skips tool results, meta entries and command wrappers', () => {
  const p = new TranscriptParser();
  p.parseLine(line({ type: 'user', message: { content: 'Fix the login page' } }));
  p.parseLine(line({ type: 'user', isMeta: true, message: { content: 'meta' } }));
  p.parseLine(line({ type: 'user', message: { content: '<command-name>/clear</command-name>' } }));
  p.parseLine(
    line({ type: 'user', message: { content: [{ type: 'tool_result', tool_use_id: 'x' }] } }),
  );
  p.parseLine('not json');
  assert.equal(p.summary.lastPrompt, 'Fix the login page');
  assert.equal(p.summary.events.length, 1);
});

test('counts a message logged over several lines once', () => {
  const p = new TranscriptParser();
  p.parseLine(
    assistant('m1', [], {}, { input_tokens: 10, output_tokens: 1, cache_creation_input_tokens: 5 }),
  );
  p.parseLine(
    assistant(
      'm1',
      [],
      {},
      { input_tokens: 10, output_tokens: 40, cache_creation_input_tokens: 5 },
    ),
  );
  p.parseLine(
    assistant('m2', [], {}, { input_tokens: 3, output_tokens: 2, cache_read_input_tokens: 900 }),
  );
  assert.deepEqual(p.summary.tokensByDay[localDay(new Date(at))], {
    input: 18,
    output: 42,
    cacheRead: 900,
  });
});

test('follows both kinds of task list', () => {
  const p = new TranscriptParser();
  p.parseLine(
    assistant('m1', [
      {
        type: 'tool_use',
        name: 'TodoWrite',
        input: {
          todos: [
            { content: 'a', status: 'completed' },
            { content: 'b', status: 'pending' },
          ],
        },
      },
    ]),
  );
  assert.deepEqual(
    p.summary.tasks.map((t) => t.done),
    [true, false],
  );

  const q = new TranscriptParser();
  q.parseLine(
    assistant('m1', [
      { type: 'tool_use', id: 't1', name: 'TaskCreate', input: { subject: 'Write tests' } },
    ]),
  );
  q.parseLine(
    line({ type: 'user', message: { content: [{ type: 'tool_result', tool_use_id: 't1' }] } }),
  );
  q.parseLine(
    assistant('m2', [
      {
        type: 'tool_use',
        id: 't2',
        name: 'TaskUpdate',
        input: { taskId: '1', status: 'completed' },
      },
    ]),
  );
  assert.deepEqual(q.summary.tasks, [{ id: '1', label: 'Write tests', done: true }]);
});

test('reports an API error until the next prompt', () => {
  const p = new TranscriptParser();
  const error = {
    type: 'assistant',
    isApiErrorMessage: true,
    message: { id: 'e', content: [{ type: 'text', text: 'Not signed in' }] },
  };
  p.parseLine(line(error));
  assert.equal(p.summary.error, 'Not signed in');
  p.parseLine(line({ type: 'user', message: { content: 'again' } }));
  assert.equal(p.summary.error, undefined);
});

test('hides things that look like keys', () => {
  const fake = ['sk', 'ant', 'api03', 'x'.repeat(20)].join('-');
  assert.equal(clip(`use ${fake} now`), 'use [hidden key] now');
});

test('reads only complete lines and picks up what is appended later', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'koyo-'));
  const file = path.join(dir, 's.jsonl');
  const cache = new TranscriptCache();
  const second = line({ type: 'user', message: { content: 'zweite Frage: größer' } });
  fs.writeFileSync(
    file,
    `${line({ type: 'user', message: { content: 'one' } })}\n${second.slice(0, 60)}`,
  );
  assert.equal((await cache.read(file)).lastPrompt, 'one');
  fs.appendFileSync(file, `${second.slice(60)}\n`);
  assert.equal((await cache.read(file)).lastPrompt, 'zweite Frage: größer');
  fs.rmSync(dir, { recursive: true });
});
