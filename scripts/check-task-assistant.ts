import assert from 'node:assert/strict';
import { askGemini } from '../lib/task-assistant';
import type { ReviewInput, ReviewStatus } from '../domain/task-reflection';

// All inputs are fixed fictional examples. Never substitute player saves or user answers.
const samples: { language: string; status: ReviewStatus; task: ReviewInput }[] = [
  { language: 'ru', status: 'meets_criteria', task: { title: 'Разобраться с циклом', skill: 'Код', activity: 'Учёба', criterion: 'Покажу цикл и назову результат', answer: 'for (let i=0;i<3;i++) console.log(i) выведет 0, 1, 2.' } },
  { language: 'kk', status: 'needs_clarification', task: { title: 'Екі жаңа сөз үйрену', skill: 'Ағылшын тілі', activity: 'Оқу', criterion: 'Екі жаңа сөздің қазақша аудармасын айтамын', answer: 'Біріншісі apple — алма, екінші сөздің аудармасын да жазып алдым.' } },
  { language: 'en', status: 'insufficient_evidence', task: { title: 'Explain a sorting algorithm', skill: 'Programming', activity: 'Study', criterion: 'Describe one step of insertion sort', answer: 'I had tea for breakfast.' } },
];
async function main() {
  for (const { language, status, task } of samples) {
    const result = await askGemini({ action: 'review', task });
    assert.ok('status' in result);
    console.log(language, result.status, result.summary, result.followUpQuestion ?? '');
    assert.equal(result.status, status);
    if (result.followUpQuestion) {
      const final = await askGemini({ action: 'review', task: { ...task, question: result.followUpQuestion, clarification: 'Екіншісі book — кітап.' } });
      assert.ok('status' in final && final.status === 'meets_criteria' && final.followUpQuestion === null);
      console.log(language, 'follow-up:', final.summary);
    }
  }
  const { title, skill, activity } = samples[0].task;
  const suggestion = await askGemini({ action: 'prepare', task: { title, skill, activity, criterion: '' } });
  assert.ok('criterion' in suggestion && suggestion.criterion);
  console.log('criterion:', suggestion.criterion);
}
main().catch(() => { console.error('Synthetic Gemini check failed. Check model availability, key, quota and expected statuses.'); process.exitCode = 1; });
