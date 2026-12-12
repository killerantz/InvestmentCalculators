import { describe, expect, it } from 'vitest'
import {
  copyPlan,
  createExamplePlan,
  newAccount,
  planContainsId,
  removeAccount,
} from './draft'
import {
  newGoal,
  goalResultsView,
  reminderDateError,
  reminderStatus,
} from './goalDraft'
import { goalEditor } from './goalEditor'
import { compareStrategies, strategyComparisonView } from './strategyComparison'
import { newStrategy } from './strategyDraft'
import { compareStress, stressComparisonView } from './stressComparison'
import { newStress } from './stressDraft'
import { newTaxDraft } from './taxDraft'
import { evaluateProjection } from './evaluateProjection'
import { parsePlanFile, serializePlanFile } from './planFile'

function example() {
  const plan = createExamplePlan()
  plan.phases = plan.phases.slice(0, 1)
  plan.horizonMonths = '12'
  plan.accounts = [
    { ...newAccount('cash'), label: 'Cash', balance: '10000', annualRate: '0' },
    {
      ...newAccount('ira'),
      label: 'IRA',
      balance: '10000',
      kind: 'traditional-ira',
      annualRate: '0',
    },
  ]
  plan.finance = {
    incomes: [],
    spending: '500',
    cashAccountId: 'cash',
    withdrawalOrder: ['cash'],
    inflation: '3',
  }
  plan.goals = [
    { ...newGoal(plan, 'reserve', 'reserve'), amount: '8000' },
    {
      ...newGoal(plan, 'dated', 'balance'),
      amount: '15000',
      targetMonth: '2026-12',
    },
    { ...newGoal(plan, 'legacy', 'legacy'), amount: '13000' },
  ]
  return plan
}

describe('goal planning and reminders', () => {
  it('compares selected balances for each strategy with taxes without changing flows', () => {
    const plan = example()
    const strategy = newStrategy(plan, 'ira-first')
    strategy.withdrawalOrder = ['ira']
    plan.strategies = [strategy]
    plan.taxes = {
      ...newTaxDraft(),
      enabled: true,
      ordinaryRate: '20',
      capitalGainsRate: '15',
      qualifiedDividendRate: '15',
    }
    const before = structuredClone(plan)
    const comparison = compareStrategies(plan)
    if (!comparison.ok) throw new Error(comparison.errors.join(' '))
    const view = strategyComparisonView(comparison.results, 'balance').goals
    const baseReserve = view.rows.find((row) => row.id === 'base:reserve')!
    const strategyReserve = view.rows.find(
      (row) => row.id === 'ira-first:reserve',
    )!
    expect(baseReserve.cells[4]).toBe('Below target in projection')
    expect(baseReserve.cells[5]).toBe('$4,000.00')
    expect(baseReserve.cells[8]).toBe('2026-05')
    expect(strategyReserve.cells[4]).toBe('Target met in projection')
    expect(strategyReserve.cells[5]).toBe('$10,000.00')
    expect(
      view.rows.find((row) => row.id === 'ira-first:legacy')!.cells[5],
    ).toBe('$12,500.00')
    for (const row of view.rows)
      expect(row.cells).toHaveLength(view.columns.length)
    const without = structuredClone(plan)
    delete without.goals
    expect(evaluateProjection(without)).toEqual(evaluateProjection(plan))
    expect(plan).toEqual(before)
  })

  it('keeps dated goals fixed and uses each horizon for legacy and reserves under stress', () => {
    const plan = example()
    const stress = newStress(plan, 'longer', 'longevity')
    stress.extraYears = '1'
    const comparison = compareStress(plan, stress)
    if (!comparison.ok) throw new Error(comparison.errors.join(' '))
    const view = stressComparisonView(comparison, 'balance').goals
    const row = (id: string) => view.rows.find((item) => item.id === id)!.cells
    expect(row('original:base:legacy')[4]).toBe('Target met in projection')
    expect(row('stress:base:legacy')[4]).toBe('Below target in projection')
    expect(row('original:base:legacy')[7]).toBe('2026-12')
    expect(row('stress:base:legacy')[7]).toBe('2027-12')
    expect(row('original:base:dated')[5]).toBe(row('stress:base:dated')[5])
    expect(row('stress:base:reserve')[5]).toBe('$0.00')
  })

  it('shows incomplete, excluded and removed-account drafts explicitly without blocking projections', () => {
    const plan = example()
    plan.goals![0]!.amount = ''
    plan.goals![1]!.enabled = false
    removeAccount(plan, 'ira')
    const outcome = compareStrategies(plan)
    if (!outcome.ok) throw new Error(outcome.errors.join(' '))
    const rows = goalResultsView(outcome.results).rows
    expect(rows.map((row) => row.cells[4])).toEqual([
      'Not assessed',
      'Excluded',
      'Not assessed',
    ])
    expect(rows[2]!.cells[2]).toContain('Removed account (ira)')
    expect(rows[2]!.cells[9]).toContain('review removed accounts')
  })

  it('round-trips unfinished drafts, review dates and checkmarks while keeping copies independent', () => {
    const plan = example()
    plan.goals![0]!.amount = ''
    plan.reminders = [
      {
        id: 'reminder-1',
        label: 'Review assumptions',
        notes: 'Synthetic checklist note',
        reviewDate: 'unfinished',
        completed: true,
      },
    ]
    const saved = serializePlanFile(plan)
    if (!saved.ok) throw new Error(saved.error)
    const loaded = parsePlanFile(saved.value)
    if (!loaded.ok) throw new Error(loaded.error)
    expect(loaded.value).toEqual(plan)
    expect(planContainsId(loaded.value, 'reserve')).toBe(true)
    expect(planContainsId(loaded.value, 'reminder-1')).toBe(true)
    const copy = copyPlan(plan, 'copy')
    copy.goals![0]!.amount = '123'
    copy.reminders![0]!.completed = false
    expect(plan.goals![0]!.amount).toBe('')
    expect(plan.reminders![0]!.completed).toBe(true)
    const envelope = JSON.parse(saved.value)
    envelope.plan.goals.push(envelope.plan.goals[0])
    expect(parsePlanFile(JSON.stringify(envelope)).ok).toBe(false)
    envelope.plan.goals.pop()
    envelope.plan.reminders[0].completed = 'yes'
    expect(parsePlanFile(JSON.stringify(envelope)).ok).toBe(false)
    delete envelope.plan.goals
    delete envelope.plan.reminders
    expect(parsePlanFile(JSON.stringify(envelope)).ok).toBe(true)
  })

  it('validates actual review dates and distinguishes due, scheduled and reviewed items', () => {
    for (const value of [
      '2025-02-29',
      '2100-02-29',
      '2026-04-31',
      '0000-01-01',
      '2026-1-01',
      '2026-13-01',
    ])
      expect(reminderDateError(value)).toBeDefined()
    for (const value of ['', '2028-02-29', '2000-02-29', '2026-12-31'])
      expect(reminderDateError(value)).toBeUndefined()
    const reminder = {
      id: 'review',
      label: 'Review',
      notes: '',
      reviewDate: '2026-12-11',
      completed: false,
    }
    expect(reminderStatus(reminder, '2026-12-11')).toBe('Review due')
    expect(reminderStatus(reminder, '2026-12-10')).toBe('Review scheduled')
    expect(reminderStatus({ ...reminder, completed: true }, '2026-12-11')).toBe(
      'Reviewed',
    )
    expect(reminderStatus({ ...reminder, reviewDate: '' }, '2026-12-11')).toBe(
      'No review date',
    )
  })

  it('edits checklist entries and goal selections and does not add the common list twice', () => {
    let plan = example()
    const editor = () =>
      goalEditor(plan, (edit) => {
        plan = structuredClone(plan)
        edit(plan)
      })
    editor().addCommonReminders()
    const count = plan.reminders!.length
    editor().addCommonReminders()
    expect(plan.reminders).toHaveLength(count)
    editor().reminders[0]!.fields[1]!.onChange('Edited note')
    editor().reminders[0]!.fields[2]!.onChange('2028-02-29')
    editor().reminders[0]!.toggle(true)
    expect(plan.reminders![0]).toMatchObject({
      notes: 'Edited note',
      reviewDate: '2028-02-29',
      completed: true,
    })
    editor().goals[0]!.accounts[1]!.toggle(true)
    expect(plan.goals![0]!.accountIds).toEqual(['cash', 'ira'])
    removeAccount(plan, 'ira')
    expect(editor().goals[0]!.hasMissingAccounts).toBe(true)
    editor().goals[0]!.clearMissing()
    expect(plan.goals![0]!.accountIds).toEqual(['cash'])
    editor().reminders[0]!.remove()
    expect(plan.reminders).toHaveLength(count - 1)
    editor().goals[0]!.remove()
    expect(plan.goals).toHaveLength(2)
  })
})
