/**
 * Outbound request budget.
 *
 * Cloudflare's free Workers plan allows only a small number of subrequests (fetch calls)
 * per invocation. Every outbound call goes through spend() so a long job stops cleanly
 * and resumes on the next run, instead of crashing half way through.
 */

export type Budget = { used: number; readonly limit: number };

export class BudgetExceededError extends Error {
  constructor() {
    super("Outbound request budget exhausted for this run.");
  }
}

/** Free plan allows 50 subrequests per invocation. Keep a little headroom. */
export const DEFAULT_SUBREQUEST_LIMIT = 45;

export function newBudget(limit: number = DEFAULT_SUBREQUEST_LIMIT): Budget {
  return { used: 0, limit };
}

export function remaining(budget: Budget): number {
  return budget.limit - budget.used;
}

export function spend(budget: Budget | undefined, count = 1): void {
  if (!budget) return;
  if (budget.used + count > budget.limit) throw new BudgetExceededError();
  budget.used += count;
}
