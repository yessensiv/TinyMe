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
  return <details className="progress-goals"><summary><Flag size={17}/>Цели <span>{goals.length}</span></summary>
    <p className="progress-hint">Создавай цели и подцели, а один шаг связывай сразу с несколькими целями одного навыка. Цели не дают дополнительного XP.</p>
    {notice&&<p role="status" className="progress-hint">{notice}</p>}
    {goals.map(goal=>{
      const branch=goalBranchIds(goals,goal.id),tasks=data.tasks.filter(task=>taskGoalIds(task).some(id=>branch.has(id))),done=tasks.filter(task=>task.status!=='planned').length;
      const children=goals.filter(child=>child.parentId===goal.id),childrenDone=children.every(child=>!!child.completedAt);
      const canComplete=(tasks.length>0||children.length>0)&&done===tasks.length&&childrenDone;
      return <article key={goal.id} className={`progress-goal-row${goal.parentId?' is-nested-goal':''}`} style={{marginInlineStart:Math.min(depthOf(goal.id)*20,80)}}>
        <h3>{goal.title}</h3><p>{data.skills.find(skill=>skill.id===goal.skillId)?.name} · {done} из {tasks.length} задач{children.length?` · ${children.length} подцелей`:''}{goal.completedAt?' · завершена':''}</p>
        {goal.description&&<p>{goal.description}</p>}
        <div className="progress-actions"><button className="button secondary" onClick={()=>onGraph(goal.skillId,`goal:${goal.id}`)}>В графе</button>{!goal.completedAt&&<button className="button secondary" disabled={busy||!canComplete} onClick={async()=>{if(await command({kind:'completeGoal',id:goal.id,at:new Date().toISOString()}))setNotice('Цель завершена. Опыт за задачи сохранён.');}}><Check size={16}/>Завершить цель</button>}</div>
      </article>;
    })}
    {active.length>0&&<form className="progress-form" onSubmit={async e=>{
      e.preventDefault();
      if(await command({kind:'addGoal',id:browserId(),title,description,skillId:selectedSkill,parentId:parent?.id,at:new Date().toISOString()})){
        setTitle('');setDescription('');setParentId('');setNotice(parent?'Подцель создана.':'Цель создана.');
      }
    }}>
      <label>Название цели<input required maxLength={160} value={title} onChange={e=>setTitle(e.target.value)} placeholder="Например, прочитать первую книгу"/></label>
      <label>Вложить в цель<select value={parentId} onChange={e=>{setParentId(e.target.value);const selected=goals.find(goal=>goal.id===e.target.value);if(selected)setSkillId(selected.skillId);}}><option value="">Основная цель</option>{goals.filter(goal=>!goal.completedAt).map(goal=><option key={goal.id} value={goal.id}>{'　'.repeat(Math.min(depthOf(goal.id),4))}{goal.title}</option>)}</select></label>
      <label>Навык цели<select disabled={!!parent} value={selectedSkill} onChange={e=>setSkillId(e.target.value)}>{active.map(skill=><option key={skill.id} value={skill.id}>{skill.name}</option>)}</select></label>
      <label>Описание цели <span className="progress-optional">необязательно</span><textarea maxLength={2000} rows={2} value={description} onChange={e=>setDescription(e.target.value)}/></label>
      <button className="button secondary" disabled={busy||!title.trim()||!selectedSkill}><Plus size={16}/>{parent?'Создать подцель':'Создать цель'}</button>
    </form>}
  </details>;
}
