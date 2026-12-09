'use client';
import { browserId } from '@/lib/browser-id';
import { useState } from 'react';
import { Flag, Plus, Check } from 'lucide-react';
import { goalBranchIds, taskGoalIds } from '@/domain/progress';
import type { useProgress } from '@/lib/use-progress';

export default function ProgressGoals({progress,onGraph}:{progress:ReturnType<typeof useProgress>;onGraph:(skill?:string,focus?:string)=>void}) {
  const {data,busy,command}=progress;
  const [title,setTitle]=useState(''),[description,setDescription]=useState(''),[skillId,setSkillId]=useState(''),[parentId,setParentId]=useState('');
  const [notice,setNotice]=useState('');
  const active=data.skills.filter(s=>!s.archived),goals=data.goals??[];
  const parent=goals.find(goal=>goal.id===parentId&&!goal.completedAt);
  const selectedSkill=parent?.skillId??(skillId||active[0]?.id||'');
  const depthOf=(goalId:string)=>{let depth=0,current=goals.find(goal=>goal.id===goalId);while(current?.parentId&&depth<8){depth++;current=goals.find(goal=>goal.id===current!.parentId);}return depth;};
  return <section className="progress-goals" aria-labelledby="progress-goals-title">
    <div className="progress-goals-heading"><span className="progress-goals-icon"><Flag size={19}/></span><div><h2 id="progress-goals-title">Цели</h2><p>{goals.length ? `${goals.length} ${goals.length===1?'цель':'целей'}` : 'Разбей важное на понятные шаги'}</p></div></div>
    <p className="progress-goals-intro">Создай цель, при желании добавь подцели. Потом привяжи одну задачу к одной или нескольким целям в форме задачи.</p>
    {notice&&<p role="status" className="progress-hint">{notice}</p>}
    {goals.length>0&&<div className="progress-goal-tree" aria-label="Список целей">{goals.map(goal=>{
      const branch=goalBranchIds(goals,goal.id),tasks=data.tasks.filter(task=>taskGoalIds(task).some(id=>branch.has(id))),done=tasks.filter(task=>task.status!=='planned').length;
      const children=goals.filter(child=>child.parentId===goal.id),childrenDone=children.every(child=>!!child.completedAt);
      const canComplete=(tasks.length>0||children.length>0)&&done===tasks.length&&childrenDone;
      return <article key={goal.id} className={`progress-goal-row${goal.parentId?' is-nested-goal':''}`} style={{marginInlineStart:Math.min(depthOf(goal.id)*20,80)}}>
        <div className="progress-goal-title-row"><h3>{goal.title}</h3>{goal.parentId&&<span className="progress-goal-badge">Подцель</span>}</div><p>{data.skills.find(skill=>skill.id===(goal.earnedSkillId ?? goal.skillId))?.name ?? 'Цель'} · {done} из {tasks.length} задач{children.length?` · ${children.length} подцелей`:''}{goal.completedAt?' · завершена':''}</p>
        {goal.description&&<p>{goal.description}</p>}
        <div className="progress-actions"><button className="button secondary" onClick={()=>onGraph(goal.skillId,`goal:${goal.id}`)}>В графе</button>{!goal.completedAt&&<button className="button secondary" disabled={busy||!canComplete} onClick={async()=>{if(await command({kind:'completeGoal',id:goal.id,at:new Date().toISOString()}))setNotice('Цель завершена. Опыт за задачи сохранён.');}}><Check size={16}/>Завершить цель</button>}</div>
      </article>;
    })}</div>}
    {goals.length===0&&active.length>0&&<p className="progress-goals-empty">Здесь появятся цели и подцели. Создай первую в форме ниже.</p>}
    {active.length>0&&<form className="progress-form progress-goals-form" onSubmit={async e=>{
      e.preventDefault();
      if(await command({kind:'addGoal',id:browserId(),title,description,skillId:selectedSkill,parentId:parent?.id,at:new Date().toISOString()})){
        setTitle('');setDescription('');setParentId('');setNotice(parent?'Подцель создана.':'Цель создана.');
      }
    }}>
      <label>Название цели или подцели<input required maxLength={160} value={title} onChange={e=>setTitle(e.target.value)} placeholder="Например, прочитать первую книгу"/></label>
      <label>Вложить в цель <span className="progress-optional">необязательно</span><select value={parentId} onChange={e=>{setParentId(e.target.value);const selected=goals.find(goal=>goal.id===e.target.value);if(selected?.skillId)setSkillId(selected.skillId);}}><option value="">Создать отдельную цель</option>{goals.filter(goal=>!goal.completedAt).map(goal=><option key={goal.id} value={goal.id}>{'　'.repeat(Math.min(depthOf(goal.id),4))}{goal.title}</option>)}</select><span className="progress-field-help">Выбери родительскую цель, чтобы создать подцель.</span></label>
      <label>Навык цели<select disabled={!!parent} value={selectedSkill} onChange={e=>setSkillId(e.target.value)}>{active.map(skill=><option key={skill.id} value={skill.id}>{skill.name}</option>)}</select></label>
      <label>Описание цели <span className="progress-optional">необязательно</span><textarea maxLength={2000} rows={2} value={description} onChange={e=>setDescription(e.target.value)}/></label>
      <button className="button secondary" disabled={busy||!title.trim()||!selectedSkill}><Plus size={16}/>{parent?'Создать подцель':'Создать цель'}</button>
      <p className="progress-field-help">Связать задачу с целями можно позже: вкладка «Задачи» → «+ Задача» → отметь нужные цели.</p>
    </form>}
    {active.length===0&&<p className="progress-goals-empty">Сначала создай активный навык во вкладке «Навыки». После этого здесь можно будет добавлять цели.</p>}
  </section>;
}
