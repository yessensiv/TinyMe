import { test } from 'node:test';
import assert from 'node:assert/strict';
import { initialProgress, parseProgress, progressCommand, skillTemplates, skillXp } from '../domain/progress';
import { readReview } from '../domain/task-reflection';
import { handleAssistant, parseAssistantInput } from '../lib/task-assistant-handler';
import { askGemini } from '../lib/task-assistant';
import { readProgress, saveProgressCommand } from '../lib/progress-storage';

const task = { title: 'Массив', skill: 'Код', activity: 'Учёба', criterion: 'Приведу пример массива', answer: 'Я придумал пример' };
const unclear = { status: 'needs_clarification', summary: 'Покажи пример.', followUpQuestion: 'Что в массиве?' } as const;
const clear = { status: 'meets_criteria', summary: 'Ты привёл массив чисел.', followUpQuestion: null } as const;
const post = (data: unknown, auth = true) => new Request('http://localhost/api/ai/review-answer', {
  method: 'POST', headers: { 'Content-Type': 'application/json', ...(auth ? { Authorization: 'Bearer sample' } : {}) }, body: JSON.stringify(data),
});

test('review input and provider output are bounded, and one final clarification ends the discussion', () => {
  assert.equal(parseAssistantInput({ ...task, userId: 'other' }, 'review'), null);
  assert.equal(parseAssistantInput({ ...task, answer: 'x'.repeat(2001) }, 'review'), null);
  assert.equal(readReview({ ...clear, status: 'approve_reward' }, false), null);
  assert.equal(readReview({ ...clear, summary: { xp: 50 } }, false), null);
  assert.equal(readReview(unclear, true), null);
  assert.deepEqual(readReview(clear, true), clear);
});

test('server rejects guests, ties the single follow-up to the same user, and offers fallback on failure', async t => {
  const keys = ['GEMINI_API_KEY', 'GEMINI_ACCESS'] as const;
  const previous = keys.map(k => process.env[k]);
  t.after(() => keys.forEach((k,i) => { if (previous[i] === undefined) delete process.env[k]; else process.env[k] = previous[i]; }));
  process.env.GEMINI_API_KEY = 'synthetic';
  process.env.GEMINI_ACCESS = 'paid';
  let user = 'test-user', calls = 0;
  const deps = {
    authenticate: async () => user,
    askGemini: async () => { calls++; return calls === 1 ? unclear : clear; },
  };
  const send = (data: unknown, auth = true) => handleAssistant(post(data, auth), 'review', deps);
  assert.equal((await send(task, false)).status, 401);
  assert.equal((await send({ ...task, answer: '🪴'.repeat(6000) })).status, 413);
  assert.equal(calls, 0);
  const first = await (await send(task)).json();
  assert.equal(first.status, unclear.status);
  const second = { ...task, question: first.followUpQuestion, clarification: '[1,2,3]', ticket: first.ticket };
  user = 'someone-else';
  assert.equal((await send(second)).status, 409);
  user = 'test-user';
  assert.deepEqual(await (await send(second)).json(), clear);
  assert.equal((await send(second)).status, 409);
  assert.equal(calls, 2);
  const offline = await handleAssistant(post(task), 'review', { ...deps, askGemini: async () => { throw Error('provider debug'); } });
  assert.equal(offline.status, 503);
  assert.doesNotMatch(await offline.text(), /provider debug/);
  delete process.env.GEMINI_API_KEY;
  assert.equal((await send(task)).status, 503);
});

test('guest save stores only a confirmed summary, round-trips, and awards normal XP once', () => {
  let raw = JSON.stringify(progressCommand(initialProgress(), { kind: 'addSkill', id: 'skill', draft: skillTemplates[0] }));
  const storage = { getItem: () => raw, setItem: (_: string, next: string) => { raw = next; } };
  const at = '2026-12-09T08:00:00Z';
  const draft = { title: task.title, description: '', dueDate: '', skillId: 'skill', difficulty: 'easy' as const, criterion: task.criterion, reviewMode: 'ai_text' as const };
  saveProgressCommand(storage, { kind: 'addTask', id: 'one', draft, at });
  assert.equal(skillXp(readProgress(storage), 'skill'), 0);
  const command = { kind: 'completeTask' as const, id: 'one', at, minutes: null, reviewSummary: clear.summary };
  saveProgressCommand(storage, command);
  saveProgressCommand(storage, command);
  const state = readProgress(storage);
  assert.equal(skillXp(state, 'skill'), 10);
  assert.equal(state.completions.length, 1);
  assert.equal(state.completions[0].reviewSummary, clear.summary);
  assert.ok(!raw.includes(task.answer));
  const future = { ...state, tasks: [{ ...state.tasks[0], reviewMode: 'future', criterion: 123 }] };
  assert.equal(parseProgress(JSON.stringify(future)).tasks[0].reviewMode, undefined);
});

test('Gemini SDK sends a stateless text-only request and parses a structured review', async t => {
  const previous = process.env.GEMINI_API_KEY;
  process.env.GEMINI_API_KEY = 'synthetic-sdk-test';
  t.after(() => { if (previous === undefined) delete process.env.GEMINI_API_KEY; else process.env.GEMINI_API_KEY = previous; });
  let calls = 0;
  t.mock.method(globalThis, 'fetch', async (url: RequestInfo | URL, init?: RequestInit) => {
    const req = new Request(url, init);
    assert.match(req.url, /\/interactions(\?|$)/);
    const sent = await req.json();
    assert.equal(sent.store, false);
    assert.equal(sent.tools, undefined);
    assert.equal(sent.response_format.mime_type, 'application/json');
    assert.deepEqual(JSON.parse(sent.input), task);
    calls++;
    return Response.json({ id: 'fixture', status: 'completed', model: 'fixture',
      steps: [{ type: 'model_output', content: [{ type: 'text', text: JSON.stringify(clear) }] }],
      output_text: JSON.stringify(clear) });
  });
  assert.deepEqual(await askGemini({ action: 'review', task }), clear);
  assert.equal(calls, 1);
});

test('opening a previous cloud goal preserves its earned skill, evidence and room reward', () => {
  const at = '2026-12-03T10:00:00Z';
  const profile = progressCommand(initialProgress(), { kind: 'addSkill', id: 'goal-skill:legacy', draft: skillTemplates[0] });
  const goal = { id: 'legacy', title: 'Прочитать главу', description: '', createdAt: at, completedAt: at,
    earnedSkillId: 'goal-skill:legacy', verification: {
      criteria: [{ kind: 'timer', label: 'Читать', target: 20 }], timerBaselineMs: 0,
      timerUsedUntilMs: 1200000, evidence: [null], rewardItemId: 'goal-reward:legacy',
    } };
  const previous = { ...profile, goals: [goal] };
  assert.deepEqual(parseProgress(JSON.stringify(previous)), previous);
});
