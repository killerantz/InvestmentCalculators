import { describe, expect, it } from 'vitest'
import {
  createExamplePlan,
  emptyChange,
  newAccount,
  planContainsId,
} from './draft'
import { newGoal } from './goalDraft'
import { newExpense } from './financeDraft'
import { newTaxDraft } from './taxDraft'
import { evaluateProjection } from './evaluateProjection'
import {
  newGoalExperiment,
  compareGoalExperiment,
  estimateGoalSavings,
  goalExperimentPlan,
  goalExperimentView,
} from './goalExperiment'
import { parsePlanFile, serializePlanFile } from './planFile'

function example() {
  const plan = createExamplePlan()
  plan.horizonMonths = '36'
  plan.accounts = [
    {
      ...newAccount('cash'),
      label: 'Cash',
      balance: '10000',
      contribution: '100',
      annualRate: '0',
    },
    {
      ...newAccount('ira'),
      label: 'IRA',
      kind: 'traditional-ira',
      balance: '20000',
      annualRate: '0',
    },
  ]
  plan.finance = {
    incomes: [],
    spending: '0',
    cashAccountId: 'cash',
    withdrawalOrder: ['cash', 'ira'],
    inflation: '0',
  }
  plan.phases = [
    {
      id: 'first',
      label: 'First',
      person: 'primary',
      years: '40',
      months: '0',
      changes: {},
    },
    {
      id: 'second',
      label: 'Second',
      person: 'primary',
      years: '41',
      months: '0',
      changes: {},
    },
    {
      id: 'third',
      label: 'Third',
      person: 'primary',
      years: '42',
      months: '0',
      changes: {},
    },
  ]
  plan.goals = [
    {
      ...newGoal(plan, 'dated', 'balance'),
      accountIds: ['cash'],
      amount: '13600',
      targetMonth: '2026-12',
    },
    { ...newGoal(plan, 'reserve', 'reserve'), amount: '10000' },
    { ...newGoal(plan, 'legacy', 'legacy'), amount: '30000' },
  ]
  return plan
}

describe('goal-funding experiments', () => {
  it('increases savings only in the chosen phase and restores inherited settings without new boundaries', () => {
    const plan = example()
    plan.phases[0]!.changes.cash = { ...emptyChange(), contribution: '200' }
    plan.phases[2]!.changes.cash = { ...emptyChange(), contribution: '50' }
    plan.finance!.transfers = [
      {
        id: 'move',
        label: 'Move',
        kind: 'transfer',
        phaseId: 'first',
        endPhaseId: 'second',
        sourceAccountId: 'ira',
        destinationAccountId: 'cash',
        amount: '10',
      },
    ]
    const experiment = {
      ...newGoalExperiment(plan, 'experiment'),
      phaseId: 'second',
      extraSavings: '300',
      targetMonth: '2027-12',
    }
    const before = structuredClone(plan)
    const result = compareGoalExperiment(plan, experiment)
    if (!result.ok) throw new Error(result.errors.join(' '))
    const [base, changed] = result.results
    const actual = changed!.projection.monthly.map(
      (month) => month.accounts[0]!.externalContributionsCents,
    )
    expect(actual).toEqual([
      ...Array(12).fill(20000),
      ...Array(12).fill(50000),
      ...Array(12).fill(5000),
    ])
    expect(changed!.projection.monthly.map((month) => month.transfers)).toEqual(
      base!.projection.monthly.map((month) => month.transfers),
    )
    expect(result.draft.phases.map((phase) => phase.id)).toEqual(
      plan.phases.map((phase) => phase.id),
    )
    expect(plan).toEqual(before)

    delete plan.phases[2]!.changes.cash
    const inherited = compareGoalExperiment(plan, experiment)
    if (!inherited.ok) throw new Error(inherited.errors.join(' '))
    expect(
      inherited.results[1]!.projection.monthly[24]!.externalContributionsCents,
    ).toBe(20000)
  })

  it('finds and verifies cent-level savings within the cap and explicitly reports cap failures', () => {
    const plan = example()
    const experiment = {
      ...newGoalExperiment(plan, 'experiment'),
      savingsLimit: '500',
    }
    const estimate = estimateGoalSavings(plan, experiment)
    expect(estimate).toMatchObject({ ok: true, found: true, amount: '200.00' })
    if (!estimate.ok || estimate.amount === null)
      throw new Error('Expected estimate.')
    const verified = compareGoalExperiment(plan, {
      ...experiment,
      extraSavings: estimate.amount,
    })
    if (!verified.ok) throw new Error(verified.errors.join(' '))
    expect(verified.assessment).toMatchObject({ met: true, marginCents: 0 })
    const less = compareGoalExperiment(plan, {
      ...experiment,
      extraSavings: '199.99',
    })
    if (!less.ok) throw new Error(less.errors.join(' '))
    expect(less.assessment.marginCents).toBe(-12)
    expect(
      estimateGoalSavings(plan, { ...experiment, savingsLimit: '199.99' }),
    ).toMatchObject({ ok: true, found: false, amount: null })
    expect(
      estimateGoalSavings(plan, { ...experiment, savingsLimit: '' }).ok,
    ).toBe(false)
    expect(
      estimateGoalSavings(plan, { ...experiment, savingsLimit: '0' }),
    ).toMatchObject({ ok: true, found: false })
    plan.goals![0]!.amount = '11000'
    expect(
      estimateGoalSavings(plan, { ...experiment, savingsLimit: '0' }),
    ).toMatchObject({ ok: true, found: true, amount: '0.00' })
  })

  it('reduces baseline and explicit phase spending but not expenses, escalation or income', () => {
    const plan = example()
    plan.finance!.spending = '1000'
    plan.finance!.spendingIncrease = '10'
    plan.finance!.expenses = [
      { ...newExpense('cost'), label: 'Cost', amount: '50', years: '40' },
    ]
    plan.phases[1]!.cashFlow = {
      spending: '2000',
      withdrawalOrder: null,
      spendingIncrease: '5',
    }
    const experiment = {
      ...newGoalExperiment(plan, 'experiment'),
      spendingReduction: '25',
    }
    const changed = goalExperimentPlan(plan, experiment)
    if (!changed.ok) throw new Error(changed.errors.join(' '))
    expect(changed.plan.finance!.spending).toBe('750.00')
    expect(changed.plan.phases[1]!.cashFlow!.spending).toBe('1500.00')
    expect(changed.plan.finance!.spendingIncrease).toBe('10')
    expect(changed.plan.phases[1]!.cashFlow!.spendingIncrease).toBe('5')
    expect(changed.plan.finance!.expenses).toEqual(plan.finance!.expenses)
    expect(changed.plan.finance!.incomes).toEqual(plan.finance!.incomes)
    const zero = goalExperimentPlan(plan, {
      ...experiment,
      spendingReduction: '100',
    })
    if (!zero.ok) throw new Error(zero.errors.join(' '))
    expect(zero.plan.finance!.spending).toBe('0.00')
    expect(
      goalExperimentPlan(plan, { ...experiment, spendingReduction: '101' }).ok,
    ).toBe(false)
  })

  it('uses the full tax projection when estimating savings rather than an untaxed growth formula', () => {
    const plan = example()
    plan.accounts[0]!.annualRate = '12'
    plan.goals![0]!.amount = '16000'
    const experiment = {
      ...newGoalExperiment(plan, 'experiment'),
      savingsLimit: '1000',
    }
    const untaxed = estimateGoalSavings(plan, experiment)
    plan.taxes = {
      ...newTaxDraft(),
      enabled: true,
      ordinaryRate: '20',
      capitalGainsRate: '15',
      qualifiedDividendRate: '15',
    }
    const taxed = estimateGoalSavings(plan, experiment)
    if (
      !taxed.ok ||
      !untaxed.ok ||
      taxed.amount === null ||
      untaxed.amount === null
    )
      throw new Error('Both projections should find a candidate.')
    expect(Number(taxed.amount)).toBeGreaterThan(Number(untaxed.amount))
    const verified = compareGoalExperiment(plan, {
      ...experiment,
      extraSavings: taxed.amount,
    })
    if (!verified.ok) throw new Error(verified.errors.join(' '))
    expect(verified.assessment.met).toBe(true)
    expect(
      verified.results[1]!.projection.taxes!.totals.taxAssessedCents,
    ).toBeGreaterThan(0)
  })

  it('changes only the selected goal date, recalculates tax funding and exposes other goal effects', () => {
    const plan = example()
    plan.finance!.spending = '1000'
    plan.accounts[0]!.balance = '0'
    plan.accounts[1]!.balance = '100000'
    plan.taxes = {
      ...newTaxDraft(),
      enabled: true,
      ordinaryRate: '20',
      capitalGainsRate: '15',
      qualifiedDividendRate: '15',
    }
    const experiment = {
      ...newGoalExperiment(plan, 'experiment'),
      extraSavings: '100',
      spendingReduction: '10',
      targetMonth: '2027-06',
    }
    const result = compareGoalExperiment(plan, experiment)
    if (!result.ok) throw new Error(result.errors.join(' '))
    expect(result.draft.horizonMonths).toBe(plan.horizonMonths)
    expect(result.draft.goals![0]!.targetMonth).toBe('2027-06')
    expect(result.draft.goals!.slice(1)).toEqual(plan.goals!.slice(1))
    expect(
      result.results[1]!.projection.taxes!.totals.taxAssessedCents,
    ).toBeLessThan(result.results[0]!.projection.taxes!.totals.taxAssessedCents)
    const view = goalExperimentView(result.results)
    expect(view.goals.rows).toHaveLength(6)
    for (const table of [view.goals, view.summary, view.contributions])
      for (const row of table.rows)
        expect(row.cells).toHaveLength(table.columns.length)
    expect(view.chart.series).toHaveLength(2)
    const unchanged = goalExperimentPlan(plan, newGoalExperiment(plan, 'zero'))
    if (!unchanged.ok) throw new Error(unchanged.errors.join(' '))
    expect(evaluateProjection(unchanged.plan)).toEqual(evaluateProjection(plan))
  })

  it('rejects invalid goal/date/account/phase choices and numeric overflow', () => {
    const plan = example()
    const experiment = newGoalExperiment(plan, 'experiment')
    for (const patch of [
      { goalId: 'missing' },
      { goalId: 'reserve' },
      { phaseId: 'missing' },
      { accountId: 'ira' },
      { targetMonth: '2029-01' },
      { targetMonth: '2026-00' },
      { targetMonth: '2025-12' },
      { extraSavings: '-1' },
      { extraSavings: '' },
      { spendingReduction: '-1' },
      { label: '' },
      { phaseId: 'second', extraSavings: '1' },
      { extraSavings: '90071992547409.91' },
    ])
      expect(compareGoalExperiment(plan, { ...experiment, ...patch }).ok).toBe(
        false,
      )
    plan.goals![0]!.accountIds.push('removed')
    expect(compareGoalExperiment(plan, experiment).ok).toBe(false)
  })

  it('saves unfinished experiment drafts and keeps adopted assumptions separate from the original', () => {
    const plan = example()
    const experiment = {
      ...newGoalExperiment(plan, 'experiment'),
      extraSavings: '200',
    }
    plan.goalExperiments = [
      experiment,
      { ...experiment, id: 'unfinished', goalId: '', extraSavings: '' },
    ]
    const before = structuredClone(plan)
    const saved = serializePlanFile(plan)
    if (!saved.ok) throw new Error(saved.error)
    const loaded = parsePlanFile(saved.value)
    if (!loaded.ok) throw new Error(loaded.error)
    expect(loaded.value).toEqual(plan)
    expect(planContainsId(loaded.value, 'unfinished')).toBe(true)
    const outcome = compareGoalExperiment(plan, experiment)
    if (!outcome.ok) throw new Error(outcome.errors.join(' '))
    expect(outcome.draft.goalExperiments).toBeUndefined()
    expect(evaluateProjection(outcome.draft)).toMatchObject({ ok: true })
    const adopted = serializePlanFile(outcome.draft)
    expect(adopted.ok).toBe(true)
    outcome.draft.accounts[0]!.balance = '999'
    expect(plan).toEqual(before)
    const malformed = JSON.parse(saved.value)
    malformed.plan.goalExperiments[1].id = 'experiment'
    expect(parsePlanFile(JSON.stringify(malformed)).ok).toBe(false)
    delete malformed.plan.goalExperiments
    expect(parsePlanFile(JSON.stringify(malformed)).ok).toBe(true)
  })
})
