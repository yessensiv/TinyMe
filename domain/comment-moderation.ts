export type AuthorAction = { type: 'authorComment'; commentId: string; mark: 'pin' | 'heart' | 'remove'; active: boolean };
export type AuthorMarks = { pinned?: boolean; authorHeart?: boolean };

export function moderateComments<T extends AuthorMarks & { id: string; parentId?: string | null }>(
  comments: T[], inThread: (comment: T) => boolean, action: AuthorAction,
) {
  const target = comments.find(c => c.id === action.commentId && inThread(c));
  if (!target) throw Error('Комментарий недоступен.');
  if (action.mark === 'remove') {
    if (!action.active) throw Error('Проверь действие.');
    comments.splice(comments.indexOf(target), 1);
    for (const c of comments) if (c.parentId === target.id) delete c.parentId;
  } else if (action.mark === 'pin') {
    if (action.active) for (const c of comments) if (c.pinned && inThread(c)) c.pinned = false;
    target.pinned = action.active;
  } else {
    target.authorHeart = action.active;
  }
}
