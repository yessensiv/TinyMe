export type RewardSnapshot = { scope: string; loaded: boolean; balance: number };

export function earnedCoins(previous: RewardSnapshot | null, next: RewardSnapshot) {
  if (!previous?.loaded || !next.loaded || previous.scope !== next.scope) return 0;
  if (!Number.isFinite(previous.balance) || !Number.isFinite(next.balance)) return 0;
  return Math.max(0, next.balance - previous.balance);
}

export function coinLabel(amount: number) {
  const last = amount % 10, lastTwo = amount % 100;
  return last === 1 && lastTwo !== 11 ? "монета" : last >= 2 && last <= 4 && (lastTwo < 12 || lastTwo > 14) ? "монеты" : "монет";
}
