import { describe, expect, it } from 'vitest'
import {
  federal2026Assumptions,
  runPlanProjection,
  uniformLifetimeFactors,
  type PlanAccount,
  type PlanProjectionInput,
} from './index'

function account(
  id: string,
  kind: PlanAccount['kind'],
  balance = 0,
): PlanAccount {
  return {
    id,
    label: id,
    kind,
    owner: 'primary',
    startingBalanceCents: balance,
    settings: {
      monthlyContributionCents: 0,
      monthlyWithdrawalCents: 0,
      annualFeeRate: 0,
      rate: { kind: 'effective', annualRate: 0 },
    },
  }
}
function input(): PlanProjectionInput {
  return {
    schedule: {
      startMonth: '2026-01',
      horizonMonths: 12,
      primaryAgeMonths: 73 * 12,
      partnerAgeMonths: 75 * 12,
      accounts: [
        account('cash', 'savings'),
        {
          ...account('ira', 'traditional-ira', 2_650_000),
          priorYearEndBalanceCents: 2_650_000,
        },
        account('roth', 'roth-ira'),
      ],
      phases: [
        {
          id: 'start',
          label: 'Start',
          start: { kind: 'plan-start' },
          changes: [],
        },
      ],
    },
    incomes: [],
    phaseChanges: [],
    cashAccountId: 'cash',
    withdrawalOrder: ['cash', 'ira'],
    monthlySpendingCents: 0,
    annualInflationRate: 0,
    rmd: {
      accounts: [
        { accountId: 'ira', startAge: 73, priorDistributionsCents: 0 },
      ],
      factors: uniformLifetimeFactors(),
    },
  }
}
function project(value: PlanProjectionInput) {
  const result = runPlanProjection(value)
  if (!result.ok) throw new Error(JSON.stringify(result.errors))
  return result.projection
}
function taxes(brackets = false): NonNullable<PlanProjectionInput['taxes']> {
  return {
    ordinaryRate: 0.2,
    capitalGainsRate: 0,
    qualifiedDividendRate: 0,
    accounts: [],
    incomes: [],
    phaseRates: [],
    ...(brackets ? { brackets: federal2026Assumptions('married-joint') } : {}),
  }
}
function conversion(): NonNullable<PlanProjectionInput['transfers']>[number] {
  return {
    id: 'convert',
    phaseId: 'start',
    kind: 'roth-conversion',
    sourceAccountId: 'ira',
    destinationAccountId: 'roth',
    monthlyAmountCents: 10_000,
  }
}
describe('optional required minimum distributions', () => {
  it('uses the frozen prior December balance, pays tax once, and deposits unused cash', () => {
    const value = input()
    value.taxes = taxes()
    value.schedule.accounts[1]!.startingBalanceCents = 3_000_000
    const result = project(value)
    expect(result.rmds).toEqual([
      {
        accountId: 'ira',
        calendarYear: 2026,
        age: 73,
        divisor: 26.5,
        referenceBalanceCents: 2_650_000,
        requiredCents: 100_000,
        priorDistributionsCents: 0,
        qualifyingDistributionsCents: 100_000,
        additionalWithdrawalsCents: 100_000,
        remainingCents: 0,
        decemberIncluded: true,
      },
    ])
    expect(
      result.monthly
        .slice(0, 11)
        .every((row) => row.automaticWithdrawalsCents === 0),
    ).toBe(true)
    expect(result.taxes!.totals.ordinaryIncomeCents).toBe(100_000)
    expect(result.taxes!.totals.taxPaidCents).toBe(20_000)
    expect(result.accounts[0]!.closingBalanceCents).toBe(80_000)
    expect(result.totals.closingBalanceCents).toBe(2_980_000)
  })

  it('credits scheduled, automatic spending, and tax withdrawals without duplicating them', () => {
    const value = input()
    value.schedule.accounts[1]!.settings.monthlyWithdrawalCents = 1_000
    value.monthlySpendingCents = 10_000
    value.taxes = taxes()
    const result = project(value)
    expect(result.rmds![0]!.additionalWithdrawalsCents).toBe(0)
    expect(result.rmds![0]!.qualifyingDistributionsCents).toBe(150_000)
    expect(result.totals.spendingCents).toBe(120_000)
    expect(result.taxes!.totals.taxPaidCents).toBe(30_000)
    expect(result.rmds![0]!.remainingCents).toBe(0)
  })

  it('takes only the remainder and uses it for spending even without taxes', () => {
    const value = input()
    value.schedule.accounts[1]!.settings.monthlyWithdrawalCents = 5_000
    value.monthlySpendingCents = 6_000
    const result = project(value)
    expect(result.rmds![0]!.additionalWithdrawalsCents).toBe(29_000)
    expect(result.rmds![0]!.qualifyingDistributionsCents).toBe(100_000)
    expect(result.totals.spendingCents).toBe(72_000)
    expect(result.accounts[0]!.closingBalanceCents).toBe(28_000)
    expect(result.totals.automaticWithdrawalsCents).toBe(40_000)
  })

  it('satisfies RMDs before the first fixed conversion, and never credits conversions', () => {
    const value = input()
    value.transfers = [conversion()]
    value.taxes = taxes()
    const result = project(value)
    expect(result.monthly[0]!.automaticWithdrawalsCents).toBe(100_000)
    expect(result.rmds![0]!.qualifyingDistributionsCents).toBe(100_000)
    expect(result.totals.rothConversionsOutCents).toBe(120_000)
    expect(result.taxes!.totals.ordinaryIncomeCents).toBe(220_000)
    expect(result.totals.closingBalanceCents).toBe(2_606_000)
  })

  it('credits cash transfers but excludes traditional rollovers and reserves their RMD first', () => {
    const value = input()
    value.transfers = [
      { ...conversion(), kind: 'transfer', destinationAccountId: 'cash' },
    ]
    expect(project(value).rmds![0]!.additionalWithdrawalsCents).toBe(0)
    value.schedule.accounts = [
      ...value.schedule.accounts,
      { ...account('other', 'traditional-ira'), priorYearEndBalanceCents: 0 },
    ]
    value.rmd!.accounts = [
      ...value.rmd!.accounts,
      { accountId: 'other', startAge: 73, priorDistributionsCents: 0 },
    ]
    value.transfers = [
      { ...conversion(), kind: 'transfer', destinationAccountId: 'other' },
    ]
    value.taxes = taxes()
    const result = project(value)
    expect(result.rmds![0]!.qualifyingDistributionsCents).toBe(100_000)
    expect(result.taxes!.totals.ordinaryIncomeCents).toBe(100_000)
  })

  it('reduces December bracket room and next-year RMDs after automatic conversions', () => {
    const value = input()
    value.schedule.horizonMonths = 24
    value.schedule.accounts[1]!.startingBalanceCents = 26_500_000
    value.schedule.accounts[1]!.priorYearEndBalanceCents = 26_500_000
    value.taxes = taxes(true)
    const base = project(value)
    value.automaticConversion = {
      sourceAccountId: 'ira',
      destinationAccountId: 'roth',
      startYear: 2026,
      endYear: 2027,
      maximumRate: 0.12,
    }
    const result = project(value)
    expect(result.automaticConversions![0]!.amountCents).toBeGreaterThan(0)
    expect(result.rmds![1]!.requiredCents).toBeLessThan(
      base.rmds![1]!.requiredCents,
    )
    const events = result.taxes!.brackets!.events
    expect(JSON.stringify(events)).toContain('Required minimum distribution')
    expect(result.rmds![0]!.remainingCents).toBe(0)
  })

  it('keeps individual owners and account requirements separate and does not apply RMDs to Roth', () => {
    const value = input()
    value.schedule.accounts = [
      ...value.schedule.accounts,
      {
        ...account('partner', 'traditional-401k', 2_460_000),
        owner: 'partner',
        priorYearEndBalanceCents: 2_460_000,
      },
    ]
    value.schedule.accounts[1]!.settings.monthlyWithdrawalCents = 100_000
    value.rmd!.accounts = [
      ...value.rmd!.accounts,
      { accountId: 'partner', startAge: 75, priorDistributionsCents: 0 },
    ]
    const result = project(value)
    expect(result.rmds).toHaveLength(2)
    expect(result.rmds![1]).toMatchObject({
      age: 75,
      divisor: 24.6,
      requiredCents: 100_000,
      additionalWithdrawalsCents: 100_000,
    })
  })

  it('uses explicit pre-start distributions without cash or tax duplication in a partial first year', () => {
    const value = input()
    value.schedule.startMonth = '2026-07'
    value.schedule.horizonMonths = 6
    value.rmd!.accounts = [
      { accountId: 'ira', startAge: 73, priorDistributionsCents: 40_000 },
    ]
    value.taxes = taxes()
    const result = project(value)
    expect(result.rmds![0]).toMatchObject({
      requiredCents: 100_000,
      additionalWithdrawalsCents: 60_000,
      qualifyingDistributionsCents: 60_000,
    })
    expect(result.taxes!.totals.ordinaryIncomeCents).toBe(60_000)
  })

  it('reports unfinished years and exhausted accounts without pretending RMDs are fulfilled', () => {
    const value = input()
    value.schedule.horizonMonths = 11
    expect(project(value).rmds![0]).toMatchObject({
      remainingCents: 100_000,
      decemberIncluded: false,
      additionalWithdrawalsCents: 0,
    })
    value.schedule.horizonMonths = 12
    value.schedule.accounts[1]!.startingBalanceCents = 50_000
    value.transfers = [conversion()]
    const result = project(value)
    expect(result.rmds![0]).toMatchObject({
      remainingCents: 50_000,
      decemberIncluded: true,
      additionalWithdrawalsCents: 50_000,
    })
    expect(result.totals.rothConversionsOutCents).toBe(0)
  })

  it('starts in the year of the entered age, uses calculated December balances later, and honors edited factors', () => {
    const value = input()
    value.schedule.primaryAgeMonths = 72 * 12
    value.schedule.horizonMonths = 24
    delete value.schedule.accounts[1]!.priorYearEndBalanceCents
    value.rmd!.factors = [{ age: 73, divisor: 10 }]
    const result = project(value)
    expect(result.rmds).toHaveLength(1)
    expect(result.rmds![0]).toMatchObject({
      calendarYear: 2027,
      referenceBalanceCents: 2_650_000,
      requiredCents: 265_000,
    })
    value.schedule.primaryAgeMonths = 72 * 12 + 1
    value.schedule.accounts[1]!.priorYearEndBalanceCents = 2_650_000
    value.schedule.horizonMonths = 12
    expect(project(value).rmds![0]!.calendarYear).toBe(2026)
  })

  it('reuses the 120+ factor and resets credited withdrawals every January', () => {
    const value = input()
    value.schedule.primaryAgeMonths = 120 * 12
    value.schedule.horizonMonths = 24
    const result = project(value)
    expect(result.rmds!.map((row) => row.requiredCents)).toEqual([
      1_325_000, 662_500,
    ])
    expect(result.rmds![1]!.age).toBe(121)
  })

  it.each([
    [
      'missing history',
      (value: PlanProjectionInput) => {
        delete value.schedule.accounts[1]!.priorYearEndBalanceCents
      },
    ],
    [
      'missing account',
      (value: PlanProjectionInput) => {
        value.rmd!.accounts = []
      },
    ],
    [
      'missing factor',
      (value: PlanProjectionInput) => {
        value.rmd!.factors = [{ age: 72, divisor: 27.4 }]
      },
    ],
    [
      'duplicate factor',
      (value: PlanProjectionInput) => {
        value.rmd!.factors = [
          { age: 73, divisor: 26.5 },
          { age: 73, divisor: 26.5 },
        ]
      },
    ],
    [
      'zero factor',
      (value: PlanProjectionInput) => {
        value.rmd!.factors = [{ age: 73, divisor: 0 }]
      },
    ],
    [
      'invalid age',
      (value: PlanProjectionInput) => {
        value.rmd!.accounts = [
          { accountId: 'ira', startAge: 0, priorDistributionsCents: 0 },
        ]
      },
    ],
    [
      'January history',
      (value: PlanProjectionInput) => {
        value.rmd!.accounts = [
          { accountId: 'ira', startAge: 73, priorDistributionsCents: 1 },
        ]
      },
    ],
    [
      'Roth rule',
      (value: PlanProjectionInput) => {
        value.rmd!.accounts = [
          { accountId: 'roth', startAge: 73, priorDistributionsCents: 0 },
        ]
      },
    ],
  ])('rejects %s instead of silently omitting RMDs', (_, change) => {
    const value = input()
    change(value)
    const result = runPlanProjection(value)
    expect(result.ok).toBe(false)
    if (!result.ok)
      expect(result.errors.some((error) => error.path.startsWith('rmd.'))).toBe(
        true,
      )
  })

  it('preserves original behavior when omitted', () => {
    const value = input()
    delete value.rmd
    const result = project(value)
    expect(result.rmds).toBeUndefined()
    expect(result.totals.closingBalanceCents).toBe(2_650_000)
    expect(result.totals.automaticWithdrawalsCents).toBe(0)
  })
})
