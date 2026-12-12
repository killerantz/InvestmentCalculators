import { describe, expect, it } from 'vitest'
import { copyPlan, createExamplePlan, newAccount, removeAccount } from './draft'
import { newBracketDraft } from './bracketDraft'
import { newTaxDraft } from './taxDraft'
import { evaluateStrategy, newStrategy, strategyPlan } from './strategyDraft'
import { compareStrategies, strategyComparisonView } from './strategyComparison'
import { strategyEditor } from './strategyEditor'

function example() {
  const plan = createExamplePlan()
  plan.horizonMonths = '24'
  plan.phases = plan.phases.slice(0, 1)
  plan.accounts = [
    { ...newAccount('cash'), label: 'Cash', balance: '20000', annualRate: '0' },
    {
      ...newAccount('ira'),
      label: 'IRA',
      kind: 'traditional-ira',
      balance: '200000',
      annualRate: '5',
    },
    {
      ...newAccount('roth'),
      label: 'Roth',
      kind: 'roth-ira',
      balance: '0',
      annualRate: '5',
    },
  ]
  plan.finance = {
    incomes: [],
    cashAccountId: 'cash',
    spending: '1000',
    withdrawalOrder: ['cash', 'ira'],
    inflation: '2',
  }
  plan.taxes = {
    ...newTaxDraft(),
    enabled: true,
    mode: 'brackets',
    brackets: newBracketDraft(),
    paymentOrder: ['cash'],
  }
  return plan
}

describe('shared-plan strategy comparison', () => {
  it('starts identical and rebuilds all strategies with current shared assumptions without mutation', () => {
    const plan = example()
    plan.strategies = [newStrategy(plan, 'one')]
    const original = structuredClone(plan)
    const first = compareStrategies(plan)
    if (!first.ok) throw new Error(first.errors.join(' '))
    expect(first.results[0]!.projection).toEqual(first.results[1]!.projection)
    expect(plan).toEqual(original)
    plan.accounts[1]!.annualRate = '8'
    plan.finance!.spendingIncrease = '3'
    const updated = compareStrategies(plan)
    if (!updated.ok) throw new Error(updated.errors.join(' '))
    expect(updated.results[0]!.projection).toEqual(
      updated.results[1]!.projection,
    )
    expect(updated.results[1]!.projection.totals.growthCents).not.toBe(
      first.results[1]!.projection.totals.growthCents,
    )
  })

  it('changes only strategy instructions and compares taxes, earnings, balances and band reports', () => {
    const plan = example()
    plan.taxes!.brackets!.rules[0]!.otherOrdinaryIncome = '40000'
    plan.strategies = [newStrategy(plan, 'ira-first')]
    plan.strategies[0]!.withdrawalOrder = ['ira', 'cash']
    const outcome = compareStrategies(plan)
    if (!outcome.ok) throw new Error(outcome.errors.join(' '))
    const [base, strategy] = outcome.results
    expect(strategy!.projection.taxes!.totals.taxAssessedCents).toBeGreaterThan(
      base!.projection.taxes!.totals.taxAssessedCents,
    )
    expect(strategy!.projection.totals.growthCents).toBeLessThan(
      base!.projection.totals.growthCents,
    )
    expect(strategy!.projection.totals.requestedSpendingCents).toBe(
      base!.projection.totals.requestedSpendingCents,
    )
    const view = strategyComparisonView(outcome.results, 'tax')
    expect(view.chart.series).toHaveLength(2)
    expect(view.chart.series[1]!.points.at(-1)!.y).toBe(
      strategy!.projection.taxes!.totals.taxAssessedCents / 100,
    )
    for (const table of [
      view.summary,
      view.accounts,
      view.calendar,
      view.conversions,
    ])
      for (const row of table.rows)
        expect(row.cells).toHaveLength(table.columns.length)
    expect(view.calendar.rows).toHaveLength(4)
    expect(
      view.summary.rows.find((row) => row.id === 'traditional')!.cells[2],
    ).toContain('vs base')
    base!.projection.totals.growthCents = -Number.MAX_SAFE_INTEGER
    strategy!.projection.totals.growthCents = Number.MAX_SAFE_INTEGER
    expect(
      strategyComparisonView(outcome.results, 'growth').summary.rows.find(
        (row) => row.id === 'growth',
      )!.cells[2],
    ).toContain('Difference exceeds the supported integer-cent range.')
  })

  it('replaces Roth conversions only, keeps other transfers, and exposes automatic conversion decisions', () => {
    const plan = example()
    plan.finance!.transfers = [
      {
        id: 'existing',
        phaseId: plan.phases[0]!.id,
        kind: 'roth-conversion',
        sourceAccountId: 'ira',
        destinationAccountId: 'roth',
        amount: '100',
      },
      {
        id: 'payout',
        phaseId: plan.phases[0]!.id,
        kind: 'transfer',
        sourceAccountId: 'ira',
        destinationAccountId: 'cash',
        amount: '50',
      },
    ]
    const none = newStrategy(plan, 'none')
    none.conversion.mode = 'none'
    const fixed = newStrategy(plan, 'fixed')
    fixed.conversion.mode = 'fixed'
    fixed.conversion.amount = '200'
    const automatic = newStrategy(plan, 'automatic')
    automatic.conversion.mode = 'bracket'
    plan.strategies = [none, fixed, automatic]
    expect(
      strategyPlan(plan, none).finance!.transfers!.map(
        (transfer) => transfer.id,
      ),
    ).toEqual(['payout'])
    const outcome = compareStrategies(plan)
    if (!outcome.ok) throw new Error(outcome.errors.join(' '))
    expect(outcome.results[1]!.projection.totals.rothConversionsInCents).toBe(0)
    expect(outcome.results[2]!.projection.totals.rothConversionsInCents).toBe(
      480_000,
    )
    expect(outcome.results[3]!.projection.automaticConversions).toHaveLength(2)
    const view = strategyComparisonView(outcome.results, 'balance')
    expect(view.conversions.rows).toHaveLength(2)
    expect(view.chart.series).toHaveLength(4)
    expect(view.chart.series[0]!.points.at(-1)!.y).toBe(
      outcome.results[0]!.projection.totals.closingBalanceCents / 100,
    )
  })

  it('supports independent phase spending and tax orders without changing spending or phase assumptions', () => {
    const plan = example()
    plan.phases.push({
      id: 'later',
      label: 'Later',
      person: 'primary',
      years: '41',
      months: '0',
      changes: {},
      cashFlow: { spending: '1500', withdrawalOrder: ['ira'] },
    })
    plan.taxes!.phaseRates.later = { paymentOrder: ['ira'] }
    const strategy = newStrategy(plan, 'orders')
    const editor = () =>
      strategyEditor(plan, strategy, (edit) => edit(strategy))
    editor().toggleWithdrawal(true)
    editor()
      .withdrawal.accounts.find((account) => account.id === 'ira')!
      .earlier()
    editor().taxFields[0]!.onChange('spending')
    editor().phases[1]!.toggleWithdrawal(true)
    editor()
      .phases[1]!.withdrawal.accounts.find((account) => account.id === 'ira')!
      .toggle(false)
    editor().phases[1]!.toggleTax(true)
    editor()
      .phases[1]!.taxOrder.accounts.find((account) => account.id === 'ira')!
      .toggle(true)
    const effective = strategyPlan(plan, strategy)
    expect(effective.finance!.withdrawalOrder).toEqual(['ira', 'cash'])
    expect(effective.phases[1]!.cashFlow).toEqual({
      spending: '1500',
      withdrawalOrder: ['cash'],
    })
    expect(effective.taxes!.phaseRates.later!.paymentOrder).toEqual([
      'cash',
      'ira',
    ])
    expect(effective.accounts).toEqual(plan.accounts)
    expect(plan.taxes!.phaseRates.later!.paymentOrder).toEqual(['ira'])
    expect(evaluateStrategy(plan, strategy).ok).toBe(true)
  })

  it('keeps copied strategies independent and clears removed account references for deliberate repair', () => {
    const plan = example()
    const strategy = newStrategy(plan, 'one')
    strategy.withdrawalOrder = ['cash', 'ira']
    strategy.taxOrder = ['ira']
    strategy.phaseOrders[plan.phases[0]!.id] = {
      withdrawal: ['ira'],
      tax: ['cash', 'ira'],
    }
    strategy.conversion.mode = 'bracket'
    plan.strategies = [strategy]
    const copy = copyPlan(plan, 'copy')
    copy.strategies![0]!.conversion.maximumRate = '22'
    copy.strategies![0]!.withdrawalOrder!.reverse()
    expect(strategy.conversion.maximumRate).toBe('12')
    expect(strategy.withdrawalOrder).toEqual(['cash', 'ira'])
    removeAccount(copy, 'ira')
    expect(copy.strategies![0]!.conversion.sourceAccountId).toBe('')
    expect(copy.strategies![0]!.taxOrder).toEqual([])
    expect(compareStrategies(copy).ok).toBe(false)
  })

  it('does not present a partial comparison when a strategy is invalid', () => {
    const plan = example()
    const strategy = newStrategy(plan, 'invalid')
    strategy.conversion.mode = 'bracket'
    strategy.conversion.startYear = '2026.5'
    plan.strategies = [strategy]
    const result = compareStrategies(plan)
    expect(result.ok).toBe(false)
    if (result.ok) throw new Error('Expected invalid strategy.')
    expect(result.errors.join(' ')).toContain('whole calendar year')
    expect(result).not.toHaveProperty('results')
  })
})
