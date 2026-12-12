import { describe, expect, it } from 'vitest'
import {
  assessBalanceGoal,
  runPlanProjection,
  type BalanceGoal,
  type PlanProjectionInput,
} from './index'

function projection(starting = 10000, contribution = 0) {
  const input: PlanProjectionInput = {
    schedule: {
      startMonth: '2026-07',
      horizonMonths: 3,
      primaryAgeMonths: 720,
      partnerAgeMonths: null,
      accounts: [
        {
          id: 'cash',
          label: 'Cash',
          owner: 'primary',
          kind: 'savings',
          startingBalanceCents: starting,
          settings: {
            monthlyContributionCents: contribution,
            monthlyWithdrawalCents: 0,
            annualFeeRate: 0,
            rate: { kind: 'effective', annualRate: 0 },
          },
        },
      ],
      phases: [
        {
          id: 'start',
          label: 'Start',
          start: { kind: 'plan-start' },
          changes: [],
        },
        {
          id: 'replenish',
          label: 'Replenish',
          start: { kind: 'age', person: 'primary', ageMonths: 721 },
          changes: [{ accountId: 'cash', monthlyContributionCents: 5000 }],
        },
      ],
    },
    incomes: [],
    phaseChanges: [],
    cashAccountId: 'cash',
    monthlySpendingCents: 1000,
    withdrawalOrder: ['cash'],
    annualInflationRate: 0,
  }
  const outcome = runPlanProjection(input)
  if (!outcome.ok) throw new Error(JSON.stringify(outcome.errors))
  return outcome.projection
}
const target = (
  kind: BalanceGoal['kind'],
  targetCents = 9500,
): BalanceGoal => ({
  kind,
  targetCents,
  accountIds: ['cash'],
  targetMonth: '2026-07',
})

describe('balance goal assessment', () => {
  it('uses the exact month-end and equality boundary without changing the projection', () => {
    const result = projection()
    const before = structuredClone(result)
    expect(assessBalanceGoal(result, target('balance', 9000))).toMatchObject({
      ok: true,
      met: true,
      balanceCents: 9000,
      marginCents: 0,
      measuredAt: '2026-07',
    })
    expect(assessBalanceGoal(result, target('balance', 9001))).toMatchObject({
      ok: true,
      met: false,
      marginCents: -1,
    })
    expect(
      assessBalanceGoal(result, {
        ...target('balance'),
        targetMonth: '2026-08',
      }),
    ).toMatchObject({
      ok: true,
      met: true,
      balanceCents: 13000,
      measuredAt: '2026-08',
    })
    expect(result).toEqual(before)
  })

  it('retains the first reserve breach even after the accounts recover', () => {
    expect(assessBalanceGoal(projection(), target('reserve'))).toEqual({
      ok: true,
      met: false,
      balanceCents: 9000,
      marginCents: -500,
      measuredAt: '2026-07',
      firstBreach: '2026-07',
    })
    expect(assessBalanceGoal(projection(), target('legacy'))).toMatchObject({
      ok: true,
      met: true,
      balanceCents: 17000,
      measuredAt: '2026-09',
      firstBreach: null,
    })
  })

  it('includes the opening reserve even when every month-end is above the floor', () => {
    expect(
      assessBalanceGoal(projection(5000, 10000), target('reserve')),
    ).toMatchObject({
      ok: true,
      met: false,
      balanceCents: 5000,
      firstBreach: 'Opening 2026-07',
      measuredAt: 'Opening 2026-07',
    })
    expect(assessBalanceGoal(projection(), target('reserve', 0))).toMatchObject(
      {
        ok: true,
        met: true,
        firstBreach: null,
      },
    )
  })

  it('does not assess malformed, out-of-horizon or missing-account goals', () => {
    const result = projection()
    for (const targetMonth of ['', '2026-7', '2026-13', '2026-06', '2026-10'])
      expect(
        assessBalanceGoal(result, { ...target('balance'), targetMonth }).ok,
      ).toBe(false)
    for (const accountIds of [[], ['missing'], ['cash', 'cash']])
      expect(
        assessBalanceGoal(result, { ...target('reserve'), accountIds }).ok,
      ).toBe(false)
    for (const amount of [-1, 0.1, NaN, Number.MAX_SAFE_INTEGER + 1])
      expect(assessBalanceGoal(result, target('legacy', amount)).ok).toBe(false)
  })
})
