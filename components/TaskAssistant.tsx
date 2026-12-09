'use client';

import { useEffect, useRef, useState } from 'react';
import { behaviors, type Skill, type Task, type TaskDraft } from '@/domain/progress';
import { boundedText, readReview, reflectionLimits, type Review } from '@/domain/task-reflection';
import { communityClient } from '@/lib/community-client';

const notice = 'По твоей кнопке текст задачи, название навыка и критерий будут отправлены в Google Gemini.';
const headings = {
  meets_criteria: 'Ответ соответствует критерию',
  needs_clarification: 'Поможет одна деталь',
  insufficient_evidence: 'По ответу пока трудно судить',
};

function context(task: TaskDraft, skill: Skill) {
  return { title: task.title.trim(), skill: skill.name, activity: behaviors[skill.behavior], criterion: task.criterion?.trim() || '' };
}

function useAssistantRequest() {
  const pending = useRef<AbortController | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => () => pending.current?.abort(), []);
  async function request(path: string, payload: object, accept: (value: Record<string, unknown>) => void) {
    if (pending.current) return;
    const controller = new AbortController();
    pending.current = controller;
    setBusy(true);
    setError('');
    try {
      const token = (await communityClient?.auth.getSession())?.data.session?.access_token;
      if (!token) { setError('Для помощника нужен вход в аккаунт. Можно продолжить самостоятельно.'); return; }
      const response = await fetch('/api/ai/' + path, {
        method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token },
        body: JSON.stringify(payload), signal: AbortSignal.any([controller.signal, AbortSignal.timeout(35000)]),
      });
      const data = await response.json();
      if (controller.signal.aborted) return;
      if (!response.ok) { setError(typeof data.error === 'string' ? data.error : 'Помощник временно недоступен.'); return; }
      accept(data);
    } catch {
      if (!controller.signal.aborted) setError('Не удалось получить ответ. Введённый текст остался в форме.');
    } finally {
      pending.current = null;
      if (!controller.signal.aborted) setBusy(false);
    }
  }
  return { busy, error, request };
}

export function TaskCheckFields({ draft, skill, change }: { draft: TaskDraft; skill?: Skill; change: (fields: Partial<TaskDraft>) => void }) {
  const [suggestion, setSuggestion] = useState('');
  const assistant = useAssistantRequest();
  const ai = draft.reviewMode === 'ai_text';
  return <fieldset className="task-assistant-fields">
    <legend>Как завершить задачу</legend>
    <div className="progress-difficulties">
      <label><input type="radio" name="review-mode" checked={!ai} onChange={() => change({ reviewMode: 'self_report' })}/><span>Самоотчёт</span></label>
      <label><input type="radio" name="review-mode" checked={ai} onChange={() => change({ reviewMode: 'ai_text' })}/><span>Разбор с AI</span></label>
    </div>
    <p className="progress-field-help">{ai ? 'Напишешь, что получилось. Помощник сравнит ответ с критерием, а ты решишь, завершить ли задачу.' : 'Когда будешь готов, подтверди выполнение самостоятельно.'}</p>
    <label>Как понять, что задача выполнена? {!ai && <small>Необязательно</small>}
      <textarea rows={2} maxLength={reflectionLimits.criterion} required={ai} value={draft.criterion ?? ''} onChange={e => change({ criterion: e.target.value })} placeholder="Например, объясню своими словами, чем цикл отличается от условия."/>
    </label>
    {ai && <>
      <p className="progress-field-help">{notice}</p>
      <button type="button" className="button secondary" disabled={assistant.busy || !draft.title.trim() || !skill}
        onClick={() => skill && void assistant.request('prepare-task', context(draft, skill), value => {
          if (!boundedText(value.criterion, reflectionLimits.criterion)) throw Error();
          setSuggestion(value.criterion);
        })}>Помочь сформулировать критерий</button>
      {assistant.busy && <p role="status">Подбираем критерий…</p>}
      {assistant.error && <p role="alert" className="progress-error">{assistant.error}</p>}
      {suggestion && <div className="task-assistant-result" role="status"><strong>Предложение помощника</strong><p>{suggestion}</p>
        <button type="button" className="button secondary" onClick={() => { change({ criterion: suggestion }); setSuggestion(''); }}>Вставить в поле</button>
      </div>}
    </>}
  </fieldset>;
}

export function TaskReflection({ task, skill, busy, close, confirm }: {
  task: Task; skill: Skill; busy: boolean; close: () => void; confirm: (summary?: string) => void;
}) {
  const [answer, setAnswer] = useState('');
  const [extra, setExtra] = useState('');
  const [result, setResult] = useState<Review | null>(null);
  const [ticket, setTicket] = useState('');
  const [calls, setCalls] = useState(0);
  const assistant = useAssistantRequest();
  const question = result?.followUpQuestion;
  async function send() {
    if (assistant.busy || calls >= 3) return;
    setCalls(count => count + 1);
    const payload = { ...context(task, skill), answer, ...(question ? { question, clarification: extra, ticket } : {}) };
    await assistant.request('review-answer', payload, data => {
      const review = readReview(data, !!question);
      if (!review || (review.followUpQuestion && typeof data.ticket !== 'string')) throw Error();
      setResult(review);
      setTicket(typeof data.ticket === 'string' ? data.ticket : '');
    });
  }
  const prompt = skill.behavior === 'study' ? 'Что ты узнал? Приведи пример.' : skill.behavior === 'desk' ? 'Что получилось? Опиши или вставь фрагмент работы.' : 'Что ты сделал и как это прошло?';
  return <div className="progress-form">
    <div className="task-assistant-result"><strong>{task.title}</strong><p>Критерий выполнения</p><span>{task.criterion}</span></div>
    <label>{prompt}<textarea autoFocus rows={4} maxLength={reflectionLimits.answer} value={answer} readOnly={!!result || assistant.busy} onChange={e => setAnswer(e.target.value)}/></label>
    {result && <div className="task-assistant-result" role="status"><strong>{headings[result.status]}</strong><p>{result.summary}</p></div>}
    {question && <label>{question}<textarea rows={2} maxLength={reflectionLimits.answer} value={extra} readOnly={assistant.busy} onChange={e => setExtra(e.target.value)}/></label>}
    {(!result || question) && <>
      <p className="progress-field-help">{notice} Gemini также получит твой ответ. Для учебной демонстрации используй вымышленные примеры.</p>
      <button type="button" className="button primary" disabled={assistant.busy || calls >= 3 || !(question ? extra : answer).trim()} onClick={() => void send()}>{question ? 'Отправить уточнение' : 'Обсудить ответ с AI'}</button>
      {calls >= 3 && !assistant.busy && <p role="status">Попытка разбора закончилась. Можно выбрать самоотчёт или вернуться позже.</p>}
    </>}
    {assistant.busy && <p role="status">Помощник читает ответ…</p>}
    {assistant.error && <p role="alert" className="progress-error">{assistant.error}</p>}
    <div className="progress-actions">
      <button type="button" className="button secondary" onClick={close}>Вернуться к задаче</button>
      <button type="button" className={'button ' + (result && !question ? 'primary' : 'secondary')} disabled={busy}
        onClick={() => confirm(result && !question ? result.summary : undefined)}>{result && !question ? 'Перейти к подтверждению' : 'Перейти к самоотчёту'}</button>
    </div>
  </div>;
}
