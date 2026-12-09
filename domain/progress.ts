import { boundedText, reflectionLimits } from './task-reflection';

export const difficulties = { easy: { label: 'Простая', xp: 10 }, medium: { label: 'Средняя', xp: 25 }, hard: { label: 'Сложная', xp: 50 } } as const;
export type Difficulty = keyof typeof difficulties;
export const behaviors = { study: 'Чтение и изучение', desk: 'Работа за столом', exercise: 'Тренировка', drawing: 'Рисование', music: 'Музыка', universal: 'Универсальное занятие' } as const;
export const skillIcons = ['book', 'code', 'dumbbell', 'languages', 'palette', 'music', 'sprout'] as const;
export const skillColors = ['#c3b1d4', '#a6c7b1', '#e8b68c', '#9bbfe2', '#dfaabd', '#d4c78e'] as const;
export const rewardTemplates = { laptop: 'Ноутбук', globe: 'Глобус', books: 'Книги', dumbbells: 'Гантели', plant: 'Растение' } as const;
export type SkillDraft = { name: string; color: string; icon: typeof skillIcons[number]; behavior: keyof typeof behaviors; reward: keyof typeof rewardTemplates };
export type Skill = SkillDraft & { id: string; archived: boolean };
export type Goal = { id: string; title: string; skillId?: string; earnedSkillId?: string; verification?: { criteria: unknown[] }; description: string; createdAt: string; completedAt?: string; parentId?: string };
export type TaskDraft = { title: string; skillId: string; difficulty: Difficulty; description: string; dueDate: string; goalId?: string; goalIds?: string[]; parentTaskId?: string; criterion?: string; reviewMode?: 'self_report' | 'ai_text' };
export type Task = TaskDraft & { id: string; createdAt: string; status: 'planned' | 'completed' | 'archived' };
export type TaskLink = { sourceId: string; targetId: string };
export type Completion = { taskId: string; skillId: string; xp: number; minutes: number | null; at: string; rulesVersion: 1; reviewSummary?: string };
export type Milestone = { skillId: string; level: number; taskId: string; at: string; reward?: SkillDraft['reward'] };
export type Progress = { version: 1; revision: number; skills: Skill[]; tasks: Task[]; completions: Completion[]; milestones: Milestone[]; displayedRewards?: string[]; goals?: Goal[]; taskLinks?: TaskLink[] };
export const initialProgress = (): Progress => ({ version: 1, revision: 0, skills: [], tasks: [], completions: [], milestones: [] });
export const taskGoalIds = (task: Pick<TaskDraft, 'goalId' | 'goalIds'>): string[] => [...new Set(task.goalIds ?? (task.goalId ? [task.goalId] : []))];
export function goalBranchIds(goals: Goal[] | undefined, id: string): Set<string> {
  const branch = new Set([id]);
  let changed = true;
  while (changed) { changed = false; for (const goal of goals ?? []) if (goal.parentId && branch.has(goal.parentId) && !branch.has(goal.id)) { branch.add(goal.id); changed = true; } }
  return branch;
}
export const skillTemplates: SkillDraft[] = [
  { name: 'Программирование', icon: 'code', color: skillColors[0], behavior: 'desk', reward: 'laptop' },
  { name: 'Английский', icon: 'languages', color: skillColors[3], behavior: 'study', reward: 'globe' },
  { name: 'Спорт', icon: 'dumbbell', color: skillColors[1], behavior: 'exercise', reward: 'dumbbells' },
  { name: 'Чтение', icon: 'book', color: skillColors[2], behavior: 'study', reward: 'books' },
];
export const threshold = (level: number) => 50 * level * (level - 1);
export function levelProgress(xp: number) {
  const level = Math.floor((1 + Math.sqrt(1 + 0.08 * xp)) / 2);
  const start = threshold(level), next = threshold(level + 1);
  const rank = level < 3 ? 'Новичок' : level < 6 ? 'Ученик' : level < 9 ? 'Практик' : level < 12 ? 'Знаток' : 'Мастер';
  return { level, rank, current: xp - start, required: next - start, remaining: next - xp };
}
export const skillXp = (state: Progress, skillId: string) => state.completions.reduce((sum, event) => sum + (event.skillId === skillId ? event.xp : 0), 0);
function fail(message: string): never { throw new Error(message); }
function validSkill(draft: SkillDraft) {
  if (!draft.name.trim() || draft.name.trim().length > 60) fail('Название навыка должно содержать от 1 до 60 символов.');
  if (!skillColors.includes(draft.color as typeof skillColors[number]) || !skillIcons.includes(draft.icon) || !Object.hasOwn(behaviors, draft.behavior) || !Object.hasOwn(rewardTemplates, draft.reward)) fail('Проверь оформление навыка.');
  return { ...draft, name: draft.name.trim() };
}
function validTask(state: Progress, draft: TaskDraft) {
  if (draft.criterion !== undefined && (typeof draft.criterion !== 'string' || draft.criterion.length > reflectionLimits.criterion)) fail('Сократи критерий до 500 символов.');
  if (draft.reviewMode === 'ai_text' && !draft.criterion?.trim()) fail('Напиши критерий, с которым помощник сравнит ответ.');
  if (!draft.title.trim() || draft.title.trim().length > 160) fail('Название задачи должно содержать от 1 до 160 символов.');
  if (!state.skills.some(skill => skill.id === draft.skillId && !skill.archived)) fail('Выбери активный навык.');
  if (!Object.hasOwn(difficulties, draft.difficulty)) fail('Выбери сложность задачи.');
  if (draft.description.length > 2000) fail('Описание должно быть не длиннее 2000 символов.');
  if (!validDate(draft.dueDate)) fail('Проверь дату задачи.');
  if (draft.parentTaskId) {
    const parent=state.tasks.find(task=>task.id===draft.parentTaskId);
    if(!parent||parent.skillId!==draft.skillId)fail('Подзадача должна относиться к навыку родительской задачи.');
    let depth=1,current:Task|undefined=parent;
    while(current?.parentTaskId){if(current.parentTaskId===draft.parentTaskId)fail('Связь подзадач не может образовать цикл.');current=state.tasks.find(task=>task.id===current!.parentTaskId);depth++;if(depth>8)fail('Вложенность задач ограничена восемью уровнями.');}
  }
  const goalIds=taskGoalIds(draft);
  if(goalIds.length>12)fail('К одной задаче можно привязать не больше 12 целей.');
  for(const id of goalIds) {
    const goal=state.goals?.find(g=>g.id===id);
    if(!goal || (goal.skillId && goal.skillId!==draft.skillId)) fail('Задача и все её цели должны относиться к одному навыку.');
    if(goal.completedAt) fail('Сними завершённую цель перед добавлением задачи.');
  }
  const rest={...draft};
  delete rest.goalId;
  return { ...rest, goalIds, title: draft.title.trim(), description: draft.description.trim() };
}
function validDate(value: string) {
  return value === '' || (/^\d{4}-\d{2}-\d{2}$/.test(value) && Number.isFinite(Date.parse(value)) && new Date(value).toISOString().slice(0, 10) === value);
}
export type ProgressCommand =
  | { kind: 'addGoal'; id: string; title: string; skillId: string; description: string; at: string; parentId?: string }
  | { kind: 'completeGoal'; id: string; at: string }
  | { kind: 'addSkill'; id: string; draft: SkillDraft }
  | { kind: 'editSkill'; id: string; draft: SkillDraft }
  | { kind: 'archiveSkill'; id: string; archived: boolean }
  | { kind: 'displayReward'; id: string; show: boolean }
  | { kind: 'addTask'; id: string; draft: TaskDraft; at: string }
  | { kind: 'connectTasks'; sourceId: string; targetId: string }
  | { kind: 'editTask'; id: string; draft: TaskDraft }
  | { kind: 'deleteTask' | 'archiveTask'; id: string }
  | { kind: 'completeTask'; id: string; minutes: number | null; at: string; reviewSummary?: string };

/** Pure command handler. Completion history is the only source of XP. */
export function progressCommand(state: Progress, command: ProgressCommand): Progress {
  let next = state;
  if (command.kind === 'addGoal') {
    if(state.goals?.some(g=>g.id===command.id))return state;
    if(!command.title.trim() || command.title.trim().length>160 || command.description.length>2000)fail('Укажи название цели до 160 символов и описание до 2000 символов.');
    if(!state.skills.some(s=>s.id===command.skillId&&!s.archived))fail('Выбери активный навык.');
    const parent=command.parentId?state.goals?.find(g=>g.id===command.parentId):undefined;
    if(command.parentId&&(!parent||(parent.skillId && parent.skillId!==command.skillId)||parent.completedAt))fail('Вложенную цель можно создать только внутри активной цели того же навыка.');
    next={...state,goals:[...(state.goals??[]),{id:command.id,title:command.title.trim(),skillId:command.skillId,description:command.description.trim(),createdAt:command.at,...(command.parentId?{parentId:command.parentId}:{})}]};
  } else if(command.kind==='completeGoal') {
    const goal=state.goals?.find(g=>g.id===command.id);
    if(!goal)fail('Цель больше не существует.');
    if(goal.completedAt)return state;
    const branch=goalBranchIds(state.goals,goal.id);
    const tasks=state.tasks.filter(t=>taskGoalIds(t).some(id=>branch.has(id)));
    const children=(state.goals??[]).filter(g=>g.parentId===goal.id);
    if((!tasks.length&&!children.length)||tasks.some(t=>t.status==='planned')||children.some(g=>!g.completedAt))fail('Сначала выполни задачи и вложенные цели.');
    next={...state,goals:state.goals!.map(g=>g.id===goal.id?{...g,completedAt:command.at}:g)};
  } else if (command.kind === 'displayReward') {
    const available = command.id === 'trophy' ? state.milestones.some(m => m.level === 9) : state.milestones.some(m => `${m.skillId}:${m.level}` === command.id);
    if (!available) fail('Эта награда ещё не открыта.');
    const source = state.milestones.find(m => `${m.skillId}:${m.level}` === command.id);
    const sameSkill = new Set(state.milestones.filter(m => m.skillId === source?.skillId).map(m => `${m.skillId}:${m.level}`));
    const selected = (state.displayedRewards ?? []).filter(id => id !== command.id && (!command.show || command.id === 'trophy' || !sameSkill.has(id)));
    if (command.show) selected.push(command.id);
    if (selected.length > 6) fail('В комнате есть место для шести наград. Сначала убери одну из выбранных.');
    next = { ...state, displayedRewards: selected };
  } else if (command.kind === 'addSkill') {
    if (state.skills.some(skill => skill.id === command.id)) return state;
    next = { ...state, skills: [...state.skills, { ...validSkill(command.draft), id: command.id, archived: false }] };
  } else if (command.kind === 'editSkill') {
    if (!state.skills.some(skill => skill.id === command.id)) fail('Навык больше не существует.');
    const draft = validSkill(command.draft);
    next = { ...state, skills: state.skills.map(skill => skill.id === command.id ? { ...skill, ...draft } : skill) };
  } else if (command.kind === 'archiveSkill') {
    if (!state.skills.some(skill => skill.id === command.id)) fail('Навык больше не существует.');
    next = { ...state, skills: state.skills.map(skill => skill.id === command.id ? { ...skill, archived: command.archived } : skill) };
  } else if (command.kind === 'addTask') {
    if (state.tasks.some(task => task.id === command.id)) return state;
    if(command.id===command.draft.parentTaskId)fail('Задача не может быть собственной подзадачей.');
    next = { ...state, tasks: [...state.tasks, { ...validTask(state, command.draft), id: command.id, createdAt: command.at, status: 'planned' }] };
  } else if(command.kind==='connectTasks') {
    if(command.sourceId===command.targetId)fail('Выбери две разные задачи для связи.');
    if(!state.tasks.some(task=>task.id===command.sourceId)||!state.tasks.some(task=>task.id===command.targetId))fail('Одна из задач больше не существует.');
    const links=state.taskLinks??[];
    if(links.some(link=>link.sourceId===command.sourceId&&link.targetId===command.targetId))return state;
    if(state.tasks.some(task=>task.id===command.targetId&&task.parentTaskId===command.sourceId))return state;
    const relations=[...links,...state.tasks.filter(task=>task.parentTaskId).map(task=>({sourceId:task.parentTaskId!,targetId:task.id}))];
    const pending=[command.targetId],visited=new Set<string>();
    while(pending.length){const id=pending.pop()!;if(id===command.sourceId)fail('Эта стрелка создаст цикл. Выбери другое направление.');if(visited.has(id))continue;visited.add(id);for(const link of relations)if(link.sourceId===id)pending.push(link.targetId);}
    next={...state,taskLinks:[...links,{sourceId:command.sourceId,targetId:command.targetId}]};
  } else {
    const task = state.tasks.find(task => task.id === command.id);
    if (!task) fail('Задача больше не существует.');
    if (command.kind === 'completeTask') {
      if (state.completions.some(event => event.taskId === task.id)) return state;
      if (task.status !== 'planned') fail('Эту задачу нельзя завершить.');
      const summary = command.reviewSummary;
      if (summary !== undefined && (task.reviewMode !== 'ai_text' || !boundedText(summary, reflectionLimits.summary))) fail('Проверь итог разбора.');
      if (!state.skills.some(skill => skill.id === task.skillId && !skill.archived)) fail('Сначала восстанови навык из архива.');
      if (command.minutes !== null && (!Number.isSafeInteger(command.minutes) || command.minutes < 0 || command.minutes > 100000)) fail('Введи целое число минут от 0 до 100000 или оставь поле пустым.');
      const xp = difficulties[task.difficulty].xp, before = levelProgress(skillXp(state, task.skillId)).level, after = levelProgress(skillXp(state, task.skillId) + xp).level;
      const milestones = [...state.milestones];
      for (let level = before + 1; level <= after; level++) {
        if (level % 3 === 0 && !milestones.some(m => m.skillId === task.skillId && m.level === level)) milestones.push({ skillId: task.skillId, level, taskId: task.id, at: command.at, reward: state.skills.find(s => s.id === task.skillId)!.reward });
      }
      next = { ...state, tasks: state.tasks.map(t => t.id === task.id ? { ...t, status: 'completed' } : t), completions: [...state.completions, { taskId: task.id, skillId: task.skillId, xp, minutes: command.minutes, at: command.at, rulesVersion: 1, ...(summary ? { reviewSummary: summary.trim() } : {}) }], milestones };
    } else if (command.kind === 'editTask') {
      if (task.status !== 'planned' && (task.reviewMode !== command.draft.reviewMode || task.criterion !== command.draft.criterion)) fail('Условия завершённой задачи уже сохранены.');
      if(command.draft.parentTaskId===task.id)fail('Задача не может быть собственной подзадачей.');
      if (task.status !== 'planned' && (task.skillId !== command.draft.skillId || task.difficulty !== command.draft.difficulty || task.dueDate !== command.draft.dueDate || taskGoalIds(task).join('|') !== taskGoalIds(command.draft).join('|'))) fail('У выполненной задачи можно менять только название и описание.');
      const draft = task.status === 'planned' ? validTask(state, command.draft) : validTask({ ...state, skills: state.skills.map(s => s.id === task.skillId ? { ...s, archived: false } : s), goals:state.goals?.map(g=>taskGoalIds(task).includes(g.id)?{...g,completedAt:undefined}:g) }, command.draft);
      next = { ...state, tasks: state.tasks.map(t => t.id === task.id ? { ...t, ...draft } : t) };
    } else if (command.kind === 'deleteTask') {
      if (task.status !== 'planned') fail('Удалять можно только незавершённые задачи.');
      if(state.tasks.some(t=>t.parentTaskId===task.id))fail('Сначала удали или перемести подзадачи.');
      next = { ...state, tasks: state.tasks.filter(t => t.id !== task.id), taskLinks:(state.taskLinks??[]).filter(link=>link.sourceId!==task.id&&link.targetId!==task.id) };
    } else {
      if (task.status === 'planned') fail('В архив можно убрать только выполненную задачу.');
      next = { ...state, tasks: state.tasks.map(t => t.id === task.id ? { ...t, status: 'archived' } : t) };
    }
  }
  return { ...next, revision: state.revision + 1 };
}

/** Refuse malformed/future saves; never replace them with a blank profile. */
export function parseProgress(raw: string | null): Progress {
  if (raw === null) return initialProgress();
  try {
    const s: Progress = JSON.parse(raw);
    if (!s || s.version !== 1 || !Number.isSafeInteger(s.revision) || s.revision < 0 || !Array.isArray(s.skills) || !Array.isArray(s.tasks) || !Array.isArray(s.completions) || !Array.isArray(s.milestones)) throw Error();
    const ids = (rows: { id: string }[]) => rows.every(r => typeof r.id === 'string' && r.id.length > 0) && new Set(rows.map(r => r.id)).size === rows.length;
    if (!ids(s.skills) || !ids(s.tasks)) throw Error();
    for (const task of s.tasks) {
      if (typeof task.criterion !== 'string' || task.criterion.length > reflectionLimits.criterion) delete task.criterion;
      if (task.reviewMode !== 'self_report' && (task.reviewMode !== 'ai_text' || !task.criterion?.trim())) delete task.reviewMode;
    }
    for (const event of s.completions) if (!boundedText(event.reviewSummary, reflectionLimits.summary)) delete event.reviewSummary;
    for(const task of s.tasks)if(task.parentTaskId){const parent=s.tasks.find(t=>t.id===task.parentTaskId);if(!parent||parent.id===task.id||parent.skillId!==task.skillId)throw Error();}
    for(const task of s.tasks){const seen=new Set<string>();let current:Task|undefined=task;while(current?.parentTaskId){if(seen.has(current.id))throw Error();seen.add(current.id);current=s.tasks.find(t=>t.id===current!.parentTaskId);if(seen.size>8)throw Error();}}
    if(s.taskLinks!==undefined){
      if(!Array.isArray(s.taskLinks))throw Error();
      const linkIds=new Set<string>();
      for(const link of s.taskLinks){const key=`${link.sourceId}\u0000${link.targetId}`;if(typeof link.sourceId!=='string'||typeof link.targetId!=='string'||link.sourceId===link.targetId||!s.tasks.some(t=>t.id===link.sourceId)||!s.tasks.some(t=>t.id===link.targetId)||linkIds.has(key))throw Error();linkIds.add(key);}
      const relations=[...s.taskLinks,...s.tasks.filter(task=>task.parentTaskId).map(task=>({sourceId:task.parentTaskId!,targetId:task.id}))];
      for(const link of relations){const pending=[link.targetId],visited=new Set<string>();while(pending.length){const id=pending.pop()!;if(id===link.sourceId)throw Error();if(visited.has(id))continue;visited.add(id);for(const nextLink of relations)if(nextLink.sourceId===id)pending.push(nextLink.targetId);}}
    }
    for (const skill of s.skills) { validSkill(skill); if (typeof skill.archived !== 'boolean') throw Error(); }
    const allActive = { ...s, skills: s.skills.map(skill => ({ ...skill, archived: false })) };
    const timestamp = (date: string) => typeof date === 'string' && Number.isFinite(Date.parse(date));
    if(s.goals!==undefined) {
      if(!Array.isArray(s.goals)||!ids(s.goals))throw Error();
      for(const goal of s.goals)if(typeof goal.title!=='string'||!goal.title.trim()||goal.title.length>160||typeof goal.description!=='string'||goal.description.length>2000||(!s.skills.some(skill=>skill.id===goal.skillId) && !(goal.skillId === undefined && Array.isArray(goal.verification?.criteria)))||!timestamp(goal.createdAt)||(goal.completedAt!==undefined&&!timestamp(goal.completedAt)))throw Error();
      for(const goal of s.goals)if(goal.parentId){const parent=s.goals.find(g=>g.id===goal.parentId);if(!parent||parent.id===goal.id||(parent.skillId && goal.skillId && parent.skillId!==goal.skillId))throw Error();}
      for(const goal of s.goals){const seen=new Set<string>();let current:Goal|undefined=goal;while(current?.parentId){if(seen.has(current.id))throw Error();seen.add(current.id);current=s.goals.find(g=>g.id===current!.parentId);}}
    }
    const validationState={...allActive,goals:s.goals?.map(g=>({...g,completedAt:undefined}))};
    for (const task of s.tasks) { validTask(validationState, task); if (!['planned', 'completed', 'archived'].includes(task.status) || !timestamp(task.createdAt)) throw Error(); }
    for(const goal of s.goals??[])if(goal.completedAt){const goals=s.goals??[],branch=goalBranchIds(goals,goal.id),tasks=s.tasks.filter(t=>taskGoalIds(t).some(id=>branch.has(id))),children=goals.filter(g=>g.parentId===goal.id);if((!goal.verification&&!tasks.length&&!children.length)||tasks.some(t=>t.status==='planned')||children.some(g=>!g.completedAt))throw Error();}
    if (new Set(s.completions.map(e => e.taskId)).size !== s.completions.length) throw Error();
    for (const e of s.completions) {
      const task = s.tasks.find(t => t.id === e.taskId);
      if (!task || task.status === 'planned' || e.skillId !== task.skillId || e.xp !== difficulties[task.difficulty].xp || e.rulesVersion !== 1 || !timestamp(e.at) || (e.minutes !== null && (!Number.isSafeInteger(e.minutes) || e.minutes < 0 || e.minutes > 100000))) throw Error();
    }
    if (s.tasks.some(t => t.status !== 'planned' && !s.completions.some(e => e.taskId === t.id))) throw Error();
    if (new Set(s.milestones.map(m => `${m.skillId}:${m.level}`)).size !== s.milestones.length) throw Error();
    for (const m of s.milestones) if (!s.completions.some(e => e.taskId === m.taskId && e.skillId === m.skillId && e.at === m.at) || !Number.isSafeInteger(m.level) || m.level < 3 || m.level % 3 !== 0 || levelProgress(skillXp(s, m.skillId)).level < m.level || (m.reward !== undefined && !Object.hasOwn(rewardTemplates, m.reward))) throw Error();
    if (s.displayedRewards !== undefined) {
      if (!Array.isArray(s.displayedRewards) || s.displayedRewards.length > 6 || new Set(s.displayedRewards).size !== s.displayedRewards.length) throw Error();
      const owners = new Set<string>();
      for (const id of s.displayedRewards) {
        const m = s.milestones.find(m => `${m.skillId}:${m.level}` === id);
        const owner = id === 'trophy' && s.milestones.some(m => m.level === 9) ? 'trophy' : m?.skillId;
        if (!owner || owners.has(owner)) throw Error(); owners.add(owner);
      }
    }
    // Snapshot legacy reward templates so changing a skill cannot replace earned art.
    s.milestones = s.milestones.map(m => m.reward ? m : { ...m, reward: s.skills.find(skill => skill.id === m.skillId)!.reward });
    return s;
  } catch { return fail('Не удалось прочитать прогресс. Сохранённые данные не изменены.'); }
}
