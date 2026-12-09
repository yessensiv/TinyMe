import { createHash, createHmac, timingSafeEqual } from 'node:crypto';
import { createClient } from '@supabase/supabase-js';
import { boundedText, reflectionLimits, type TaskContext } from '../domain/task-reflection';
import { askGemini, type AssistantInput } from './task-assistant';

const json = (data: unknown, status = 200) => Response.json(data, { status, headers: { 'Cache-Control': 'no-store' } });
const issue = (message: string, status: number) => json({ error: message }, status);
const maxBytes = 16384;

async function readBody(request: Request): Promise<unknown> {
  if (Number(request.headers.get('content-length')) > maxBytes) throw new RangeError();
  const reader = request.body?.getReader();
  if (!reader) throw Error();
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > maxBytes) { await reader.cancel(); throw new RangeError(); }
      chunks.push(value);
    }
    return JSON.parse(Buffer.concat(chunks).toString('utf8'));
  } finally { reader.releaseLock(); }
}

export function parseAssistantInput(body: unknown, action: AssistantInput['action']): AssistantInput | null {
  if (!body || typeof body !== 'object' || Array.isArray(body)) return null;
  const data = body as Record<string, unknown>;
  const { title, skill, activity, criterion, answer, question, clarification } = data;
  const allowed = ['title', 'skill', 'activity', 'criterion', ...(action === 'review' ? ['answer', 'question', 'clarification', 'ticket'] : [])];
  if (Object.keys(data).some(key => !allowed.includes(key)) || !boundedText(title, 160) || !boundedText(skill, 60) ||
      !boundedText(activity, 60) || typeof criterion !== 'string' || criterion.length > reflectionLimits.criterion) return null;
  const task: TaskContext = { title, skill, activity, criterion };
  if (action === 'prepare') return { action, task };
  if (!criterion.trim() || !boundedText(answer, reflectionLimits.answer)) return null;
  if (question === undefined && clarification === undefined && data.ticket === undefined) return { action, task: { ...task, answer } };
  if (!boundedText(question, reflectionLimits.question) || !boundedText(clarification, reflectionLimits.answer) || !boundedText(data.ticket, 160)) return null;
  return { action, task: { ...task, answer, question, clarification } };
}

async function authenticate(token: string) {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key) return null;
  const client = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } });
  const { data, error } = await client.auth.getUser(token);
  return error || data.user?.is_anonymous ? null : data.user?.id;
}

// Bounded per-process counters. Set provider quotas as the shared deployment ceiling.
const counts = new Map<string, number>();
let hour = -1;
let total = 0;
const usedTickets = new Map<string, number>();
function reserve(user: string, now: number) {
  const window = Math.floor(now / 3600000);
  if (window !== hour) { counts.clear(); total = 0; hour = window; }
  const used = counts.get(user) ?? 0;
  if (used >= 12 || total >= 120) return false;
  counts.set(user, used + 1);
  total++;
  return true;
}

function ticketFor(user: string, input: TaskContext & { answer: string }, question: string, expires: number, secret: string) {
  const { title, skill, activity, criterion, answer } = input;
  const hash = createHash('sha256').update(JSON.stringify([user, title, skill, activity, criterion, answer, question, expires])).digest();
  return expires + '.' + createHmac('sha256', secret).update(hash).digest('hex');
}

export async function handleAssistant(request: Request, action: AssistantInput['action'], deps = { authenticate, askGemini }) {
  if (request.method !== 'POST') return issue('Используй форму задачи.', 405);
  if (request.headers.get('content-type')?.split(';')[0].trim().toLowerCase() !== 'application/json') return issue('Нужен текстовый запрос.', 415);
  const token = /^Bearer ([^\s]+)$/i.exec(request.headers.get('authorization') ?? '')?.[1];
  if (!token) return issue('Для AI-помощника войди в аккаунт. Самоотчёт доступен и гостю.', 401);
  const secret = process.env.GEMINI_API_KEY;
  const developer = process.env.NODE_ENV === 'development' && process.env.GEMINI_DEMO_USER_ID;
  if (!secret || (process.env.GEMINI_ACCESS !== 'paid' && !developer)) return issue('AI-помощник пока не подключён. Можно продолжить самостоятельно.', 503);
  let body: unknown;
  try { body = await readBody(request); } catch (error) {
    return error instanceof RangeError ? issue('Текст слишком большой.', 413) : issue('Проверь текст запроса.', 400);
  }
  const input = parseAssistantInput(body, action);
  if (!input) return issue('Проверь заполненные поля задачи и длину ответа.', 400);
  try {
    const user = await deps.authenticate(token);
    if (!user) return issue('Войди в аккаунт ещё раз или выбери самоотчёт.', 401);
    if (process.env.GEMINI_ACCESS !== 'paid' && user !== developer) return issue('Помощник пока доступен только тестовому аккаунту.', 403);
    const now = Date.now();
    for (const [id, expiry] of usedTickets) if (expiry <= now) usedTickets.delete(id);
    if (input.action === 'review' && input.task.question) {
      const { ticket } = body as { ticket: string };
      const expires = Number(ticket.split('.')[0]);
      const expected = ticketFor(user, input.task, input.task.question, expires, secret);
      const actualBytes = Buffer.from(ticket);
      if (expires <= now || !Number.isSafeInteger(expires) || actualBytes.length !== Buffer.byteLength(expected) ||
          !timingSafeEqual(actualBytes, Buffer.from(expected)) || usedTickets.has(ticket)) {
        return issue('Попытка уточнения закончилась. Можно вернуться к задаче или завершить её самостоятельно.', 409);
      }
      if (!reserve(user, now)) return issue('Достигнут лимит запросов на этот час. Самоотчёт доступен.', 429);
      usedTickets.set(ticket, expires);
    } else if (!reserve(user, now)) return issue('Достигнут лимит запросов на этот час. Самоотчёт доступен.', 429);

    const result = await deps.askGemini(input, request.signal);
    if (input.action === 'review' && 'followUpQuestion' in result && result.followUpQuestion) {
      return json({ ...result, ticket: ticketFor(user, input.task, result.followUpQuestion, now + 15 * 60000, secret) });
    }
    return json(result);
  } catch {
    return issue('Сейчас помощник не отвечает. Можно вернуться к задаче или завершить её самостоятельно.', 503);
  }
}
