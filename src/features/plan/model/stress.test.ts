import { describe, expect, it } from 'vitest'
import { createExamplePlan, newAccount } from './draft'
import { newStress, stressPlan, type StressKind } from './stressDraft'
import { compareStress, stressComparisonView } from './stressComparison'
import { newStrategy } from './strategyDraft'
import { newRmdDraft } from './rmdDraft'
import { newTaxDraft } from './taxDraft'
import { parsePlanFile, serializePlanFile } from './planFile'

function example() {
  const plan = createExamplePlan()
  plan.horizonMonths = '36'
  plan.primaryYears = '73'
  plan.phases = plan.phases.slice(0, 1)
  plan.accounts = [
    { ...newAccount('cash'), label: 'Cash', balance: '20000', annualRate: '0' },
    {
      ...newAccount('ira'),
      label: 'IRA',
      kind: 'traditional-ira',
      balance: '265000',
      priorYearEndBalance: '265000',
      annualRate: '5',
    },
    { ...newAccount('roth'), label: 'Roth', kind: 'roth-ira', annualRate: '5' },
  ]
  plan.finance = {
    incomes: [],
    cashAccountId: 'cash',
    spending: '1000',
    spendingIncrease: '2',
    inflation: '3',
    withdrawalOrder: ['cash', 'ira'],
  }
  plan.rmd = {
    ...newRmdDraft(),
    enabled: true,
    accounts: { ira: { startAge: '73', priorDistributions: '0' } },
  }
  plan.taxes = {
    ...newTaxDraft(),
    enabled: true,
    ordinaryRate: '20',
    capitalGainsRate: '15',
    qualifiedDividendRate: '15',
  }
  const strategy = newStrategy(plan, 'convert')
  strategy.conversion.mode = 'fixed'
  strategy.conversion.amount = '1000'
  plan.strategies = [strategy]
  return plan
}
describe('stress scenarios and potential expenses', () => {
  it('compares each strategy without mutating the plan and recalculates RMDs under downturns', () => {
    const plan = example()
    const stress = newStress(plan, 'downturn', 'downturn')
    const original = structuredClone(plan)
    expect(stress.accountIds).toEqual(['ira', 'roth'])
    const result = compareStress(plan, stress)
    if (!result.ok) throw new Error(result.errors.join(' '))
    expect(result.results).toHaveLength(4)
    expect(plan).toEqual(original)
    expect(
      result.pairs[0]!.changed.projection.rmds![1]!.requiredCents,
    ).toBeLessThan(result.pairs[0]!.base.projection.rmds![1]!.requiredCents)
    expect(
      result.pairs[0]!.changed.projection.totals.closingBalanceCents,
    ).toBeLessThan(result.pairs[0]!.base.projection.totals.closingBalanceCents)
    const view = stressComparisonView(result, 'balance')
    expect(view.chart.series).toHaveLength(4)
    for (const row of view.summary.rows)
      expect(row.cells).toHaveLength(view.summary.columns.length)
    expect(compareStress(plan, stress)).toEqual(result)
  })

  it('adds percentage points to baseline and phase escalation without changing income or individual expenses', () => {
    const plan = example()
    plan.phases[0]!.cashFlow = {
      spending: null,
      spendingIncrease: '4',
      withdrawalOrder: null,
    }
    const stress = newStress(plan, 'inflation', 'inflation')
    const changed = stressPlan(plan, stress)
    if (!changed.ok) throw new Error(changed.errors.join(' '))
    expect(Number(changed.plan.finance!.inflation)).toBe(5)
    expect(Number(changed.plan.finance!.spendingIncrease)).toBe(4)
    expect(Number(changed.plan.phases[0]!.cashFlow!.spendingIncrease)).toBe(6)
    const result = compareStress(plan, stress)
    if (!result.ok) throw new Error(result.errors.join(' '))
    expect(
      result.pairs[0]!.changed.projection.monthly[12]!.requestedSpendingCents,
    ).toBe(106_000)
    expect(
      result.pairs[0]!.base.projection.monthly[12]!.requestedSpendingCents,
    ).toBe(104_000)
    stress.spendingPoints = '0'
    const inflationOnly = compareStress(plan, stress)
    if (!inflationOnly.ok) throw new Error(inflationOnly.errors.join(' '))
    expect(
      inflationOnly.pairs[0]!.base.projection.totals.closingBalanceCents,
    ).toBe(
      inflationOnly.pairs[0]!.changed.projection.totals.closingBalanceCents,
    )
    expect(
      inflationOnly.pairs[0]!.changed.projection.totals.realClosingBalanceCents,
    ).toBeLessThan(
      inflationOnly.pairs[0]!.base.projection.totals.realClosingBalanceCents,
    )
  })

  it('charges only included potential expenses once in the chosen relative month and exposes funding failure', () => {
    const plan = example()
    plan.startMonth = '2026-07'
    const stress = newStress(plan, 'costs', 'expense')
    stress.expenses = [
      {
        id: 'car',
        label: 'Car',
        enabled: true,
        amount: '1000000',
        year: '2',
        month: '3',
      },
      {
        id: 'roof',
        label: 'Roof',
        enabled: true,
        amount: '20000',
        year: '2',
        month: '3',
      },
      {
        id: 'fence',
        label: 'Fence',
        enabled: false,
        amount: '',
        year: '',
        month: '',
      },
    ]
    const result = compareStress(plan, stress)
    if (!result.ok) throw new Error(result.errors.join(' '))
    const changed = result.pairs[0]!.changed.projection
    expect(changed.monthly[14]!.calendarMonth).toBe('2027-09')
    expect(changed.monthly[14]!.scheduledExpenseCents).toBe(102_000_000)
    expect(changed.totals.scheduledExpenseCents).toBe(102_000_000)
    expect(changed.firstShortfallMonth).toBe(15)
    expect(changed.totals.shortfallCents).toBeGreaterThan(0)
    expect(result.pairs[0]!.base.projection.totals.scheduledExpenseCents).toBe(
      0,
    )
  })

  it('extends the final phase while retaining the original-horizon comparison and conversion dates', () => {
    const plan = example()
    const stress = newStress(plan, 'longer', 'longevity')
    const result = compareStress(plan, stress)
    if (!result.ok) throw new Error(result.errors.join(' '))
    const { base, changed } = result.pairs[0]!
    expect(changed.projection.monthly).toHaveLength(96)
    expect(changed.projection.monthly.slice(0, 36)).toEqual(
      base.projection.monthly,
    )
    const view = stressComparisonView(result, 'balance')
    expect(view.summary.rows[0]!.cells[3]).toBe(view.summary.rows[0]!.cells[4])
  })

  it('saves unfinished and disabled expense ideas along with all scenario inputs', () => {
    const plan = example()
    plan.stresses = (
      ['downturn', 'inflation', 'expense', 'longevity'] as StressKind[]
    ).map((kind) => newStress(plan, kind, kind))
    plan.stresses[2]!.expenses = [
      {
        id: 'roof',
        label: 'Roof',
        enabled: false,
        amount: '',
        year: '10',
        month: '',
      },
    ]
    const saved = serializePlanFile(plan)
    if (!saved.ok) throw new Error(saved.error)
    const loaded = parsePlanFile(saved.value)
    if (!loaded.ok) throw new Error(loaded.error)
    expect(loaded.value).toEqual(plan)
    expect(compareStress(loaded.value, loaded.value.stresses![0]!)).toEqual(
      compareStress(plan, plan.stresses[0]!),
    )
  })

  it('rejects missing accounts, incomplete costs, out-of-range timing and oversized horizons', () => {
    const plan = example()
    const downturn = newStress(plan, 'down', 'downturn')
    downturn.accountIds = ['missing']
    expect(compareStress(plan, downturn).ok).toBe(false)
    downturn.accountIds = ['ira']
    downturn.startYear = '3'
    expect(compareStress(plan, downturn).ok).toBe(false)
    const expense = newStress(plan, 'cost', 'expense')
    expect(compareStress(plan, expense).ok).toBe(false)
    expense.expenses = [
      {
        id: 'roof',
        label: 'Roof',
        enabled: true,
        amount: '',
        year: '4',
        month: '1',
      },
    ]
    const invalid = compareStress(plan, expense)
    expect(invalid.ok).toBe(false)
    if (!invalid.ok) expect(invalid.errors).toHaveLength(2)
    const longer = newStress(plan, 'long', 'longevity')
    longer.extraYears = '100'
    expect(compareStress(plan, longer).ok).toBe(false)
  })
})
