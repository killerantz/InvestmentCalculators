import type { PlanProjection } from './projectionTypes'

export type BalanceGoal = {
  kind: 'balance' | 'reserve' | 'legacy'
  targetCents: number
  accountIds: readonly string[]
  targetMonth: string
}

export type GoalAssessment =
  | { ok: false; reason: string }
  | {
      ok: true
      met: boolean
      balanceCents: number
      marginCents: number
      measuredAt: string
      firstBreach: string | null
    }

/** Assess existing balances only; goals never alter projection cash flows. */
export function assessBalanceGoal(
  projection: PlanProjection,
  goal: BalanceGoal,
): GoalAssessment {
  if (!Number.isSafeInteger(goal.targetCents) || goal.targetCents < 0)
    return {
      ok: false,
      reason: 'Enter a nonnegative target within the supported cent range.',
    }
  if (
    goal.accountIds.length === 0 ||
    new Set(goal.accountIds).size !== goal.accountIds.length ||
    goal.accountIds.some(
      (id) => !projection.accounts.some((account) => account.accountId === id),
    )
  )
    return {
      ok: false,
      reason:
        'Select existing accounts without duplicates; review removed accounts.',
    }
  const first = projection.monthly[0]
  const last = projection.monthly.at(-1)
  if (!first || !last)
    return { ok: false, reason: 'No projection months are available.' }
  if (!['balance', 'reserve', 'legacy'].includes(goal.kind))
    return { ok: false, reason: 'Choose a supported goal type.' }
  const selected = new Set(goal.accountIds)
  const sum = (
    accounts: readonly { accountId: string; closingBalanceCents: number }[],
  ) =>
    accounts
      .filter((account) => selected.has(account.accountId))
      .reduce((total, account) => total + account.closingBalanceCents, 0)
  let measuredAt: string
  let balanceCents: number
  let firstBreach: string | null = null
  if (goal.kind === 'reserve') {
    balanceCents = projection.accounts
      .filter((account) => selected.has(account.accountId))
      .reduce((total, account) => total + account.openingBalanceCents, 0)
    measuredAt = `Opening ${first.calendarMonth}`
    if (balanceCents < goal.targetCents) firstBreach = measuredAt
    for (const month of projection.monthly) {
      const balance = sum(month.accounts)
      if (balance < goal.targetCents && firstBreach === null)
        firstBreach = month.calendarMonth
      if (balance < balanceCents) {
        balanceCents = balance
        measuredAt = month.calendarMonth
      }
    }
  } else {
    const month =
      goal.kind === 'legacy'
        ? last
        : projection.monthly.find(
            (row) => row.calendarMonth === goal.targetMonth,
          )
    if (!month)
      return {
        ok: false,
        reason: `Enter a target month (YYYY-MM) within this result: ${first.calendarMonth} through ${last.calendarMonth}.`,
      }
    balanceCents = sum(month.accounts)
    measuredAt = month.calendarMonth
  }
  if (!Number.isSafeInteger(balanceCents))
    return {
      ok: false,
      reason: 'Selected balances exceed the supported cent range.',
    }
  return {
    ok: true,
    met: balanceCents >= goal.targetCents,
    balanceCents,
    marginCents: balanceCents - goal.targetCents,
    measuredAt,
    firstBreach,
  }
}
