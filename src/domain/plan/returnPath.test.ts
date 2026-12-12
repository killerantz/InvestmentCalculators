import { describe, expect, it } from 'vitest'
import { runPlanProjection, type PlanProjectionInput } from './index'

function input(): PlanProjectionInput {
  const settings = {
    monthlyContributionCents: 0,
    monthlyWithdrawalCents: 0,
    annualFeeRate: 0,
    rate: { kind: 'effective' as const, annualRate: 0 },
  }
  return {
    schedule: {
      startMonth: '2026-07',
      horizonMonths: 36,
      primaryAgeMonths: 60 * 12,
      partnerAgeMonths: null,
      accounts: [
        {
          id: 'cash',
          label: 'Cash',
          owner: 'primary',
          kind: 'savings',
          startingBalanceCents: 10_000,
          settings,
        },
        {
          id: 'invested',
          label: 'Invested',
          owner: 'primary',
          kind: 'traditional-ira',
          startingBalanceCents: 1_000_000,
          settings: {
            ...settings,
            rate: { kind: 'nominal', annualRate: 0.06, periodsPerYear: 12 },
          },
        },
      ],
      phases: [
        {
          id: 'first',
          label: 'First',
          start: { kind: 'plan-start' },
          changes: [],
        },
        {
          id: 'second',
          label: 'Second',
          start: { kind: 'age', person: 'primary', ageMonths: 61 * 12 },
          changes: [
            {
              accountId: 'invested',
              rate: { kind: 'effective', annualRate: 0.1 },
            },
          ],
        },
      ],
    },
    incomes: [],
    phaseChanges: [],
    cashAccountId: 'cash',
    monthlySpendingCents: 0,
    withdrawalOrder: ['invested'],
    annualInflationRate: 0,
    returnPath: [
      { accountId: 'invested', startMonth: 1, endMonth: 12, annualRate: -0.2 },
      { accountId: 'invested', startMonth: 13, endMonth: 24, annualRate: 0.1 },
    ],
  }
}
function project(value: PlanProjectionInput) {
  const result = runPlanProjection(value)
  if (!result.ok) throw new Error(JSON.stringify(result.errors))
  return result.projection
}
describe('deterministic account return paths', () => {
  it('uses effective total-return periods, preserves cash, and resumes the current phase rate', () => {
    const value = input()
    const before = structuredClone(value)
    const result = project(value)
    expect(
      Math.abs(result.monthly[11]!.accounts[1]!.closingBalanceCents - 800_000),
    ).toBeLessThanOrEqual(10)
    expect(
      Math.abs(result.monthly[23]!.accounts[1]!.closingBalanceCents - 880_000),
    ).toBeLessThanOrEqual(10)
    expect(result.monthly[24]!.accounts[1]!.growthCents).toBe(
      Math.round(
        result.monthly[23]!.accounts[1]!.closingBalanceCents *
          (Math.pow(1.1, 1 / 12) - 1),
      ),
    )
    expect(result.accounts[0]!.closingBalanceCents).toBe(10_000)
    expect(value).toEqual(before)
    expect(project(value)).toEqual(result)
    for (const month of result.monthly)
      expect(month.closingBalanceCents).toBe(
        month.openingBalanceCents + month.growthCents,
      )
  })

  it('shows sequence risk with withdrawals despite identical compounded returns', () => {
    const early = input()
    early.schedule.horizonMonths = 24
    early.monthlySpendingCents = 20_000
    const late = structuredClone(early)
    late.returnPath = [
      { accountId: 'invested', startMonth: 1, endMonth: 12, annualRate: 0.1 },
      { accountId: 'invested', startMonth: 13, endMonth: 24, annualRate: -0.2 },
    ]
    expect(project(early).totals.closingBalanceCents).toBeLessThan(
      project(late).totals.closingBalanceCents,
    )
    early.monthlySpendingCents = 0
    late.monthlySpendingCents = 0
    expect(
      Math.abs(
        project(early).totals.closingBalanceCents -
          project(late).totals.closingBalanceCents,
      ),
    ).toBeLessThanOrEqual(10)
  })

  it.each([
    { accountId: 'missing', startMonth: 1, endMonth: 12, annualRate: 0 },
    { accountId: 'invested', startMonth: 1, endMonth: 12, annualRate: -1 },
    { accountId: 'invested', startMonth: 0, endMonth: 12, annualRate: 0 },
    { accountId: 'invested', startMonth: 14, endMonth: 12, annualRate: 0 },
    { accountId: 'invested', startMonth: 25, endMonth: 37, annualRate: 0 },
    { accountId: 'invested', startMonth: 12, endMonth: 20, annualRate: 0 },
  ])('rejects invalid or overlapping periods: %j', (period) => {
    const value = input()
    value.returnPath = [...value.returnPath!, period]
    expect(runPlanProjection(value).ok).toBe(false)
  })
})
