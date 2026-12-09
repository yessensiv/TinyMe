export const reflectionLimits = { criterion: 500, answer: 2000, question: 240, summary: 600 } as const;
export const reviewStatuses = ['meets_criteria', 'needs_clarification', 'insufficient_evidence'] as const;
export type ReviewStatus = typeof reviewStatuses[number];
export type Review = { status: ReviewStatus; summary: string; followUpQuestion: string | null };
export type TaskContext = { title: string; skill: string; activity: string; criterion: string };
export type ReviewInput = TaskContext & { answer: string; question?: string; clarification?: string };

export function boundedText(value: unknown, max: number): value is string {
  return typeof value === 'string' && !!value.trim() && value.length <= max;
}

export function readReview(value: unknown, final: boolean): Review | null {
  if (!value || typeof value !== 'object') return null;
  const { status, summary, followUpQuestion } = value as Partial<Review>;
  if (!reviewStatuses.includes(status as ReviewStatus) || !boundedText(summary, reflectionLimits.summary)) return null;
  if (status === 'needs_clarification') {
    if (final || !boundedText(followUpQuestion, reflectionLimits.question)) return null;
    return { status, summary: summary.trim(), followUpQuestion: followUpQuestion.trim() };
  }
  if (followUpQuestion !== null) return null;
  return { status: status as ReviewStatus, summary: summary.trim(), followUpQuestion: null };
}
