import { describe, expect, it } from 'vitest'
import { createExamplePlan, newAccount, removeAccount } from './draft'
import { evaluateProjection } from './evaluateProjection'
import { groupEditorIssues } from './editorValidation'
import { newRmdDraft } from './rmdDraft'
import { rmdEditor } from './rmdEditor'
import { compareStrategies, strategyComparisonView } from './strategyComparison'
import { newStrategy } from './strategyDraft'
import {
  parsePlanFile,
  serializePlanFile,
  planFileFormat,
  planFileVersion,
} from './planFile'
import { planReportView } from './planReportView'

function example() {
  const plan = createExamplePlan()
  plan.primaryYears = '73'
  plan.horizonMonths = '24'
  plan.phases = plan.phases.slice(0, 1)
  plan.accounts = [
    { ...newAccount('cash'), label: 'Cash', annualRate: '0' },
    {
      ...newAccount('ira'),
      label: 'IRA',
      kind: 'traditional-ira',
      balance: '265000',
      priorYearEndBalance: '265000',
      annualRate: '0',
    },
    { ...newAccount('roth'), label: 'Roth', kind: 'roth-ira', annualRate: '0' },
  ]
  plan.rmd = {
    ...newRmdDraft(),
    enabled: true,
    accounts: { ira: { startAge: '73', priorDistributions: '0' } },
  }
  return plan
}

describe('RMD editing and comparison', () => {
  it('recomputes future requirements for each conversion strategy and preserves them through JSON', () => {
    const plan = example()
    const strategy = newStrategy(plan, 'convert')
    strategy.conversion.mode = 'fixed'
    strategy.conversion.amount = '1000'
    plan.strategies = [strategy]
    const saved = serializePlanFile(plan)
    if (!saved.ok) throw new Error(saved.error)
    const loaded = parsePlanFile(saved.value)
    if (!loaded.ok) throw new Error(loaded.error)
    expect(loaded.value.rmd).toEqual(plan.rmd)
    const comparison = compareStrategies(loaded.value)
    if (!comparison.ok) throw new Error(comparison.errors.join(' '))
    const base = comparison.results[0]!.projection
    const variant = comparison.results[1]!.projection
    expect(variant.rmds![1]!.requiredCents).toBeLessThan(
      base.rmds![1]!.requiredCents,
    )
    const view = strategyComparisonView(comparison.results, 'balance')
    expect(
      view.summary.rows.find((row) => row.id === 'rmd-required')!.cells[2],
    ).toContain('vs base')
    for (const row of view.calendar.rows)
      expect(row.cells).toHaveLength(view.calendar.columns.length)
    const report = planReportView(variant, plan, {
      interval: 'annual',
      year: 1,
      hiddenSeries: [],
      timeUnit: 'years',
      metric: 'closing',
      basis: 'nominal',
      realColumns: false,
    })
    expect(report.rmdReport!.hasUnmet).toBe(false)
    for (const row of report.rmdReport!.table.rows)
      expect(row.cells).toHaveLength(report.rmdReport!.table.columns.length)
    expect(report.rmdReport!.table.rows[0]!.cells.at(-1)).toBe(
      'Met by December',
    )
  })

  it('keeps assumptions editable, surfaces incomplete fields in Tax assumptions, and ignores disabled RMD drafts', () => {
    const plan = example()
    const model = () =>
      rmdEditor(
        plan,
        (edit) => edit(plan),
        [],
        false,
        () => {},
      )
    model().accounts[0]!.fields[0]!.onChange('')
    const invalid = evaluateProjection(plan)
    expect(invalid.ok).toBe(false)
    if (!invalid.ok)
      expect(groupEditorIssues(invalid.errors, plan)[0]!.value).toBe('taxes')
    model().toggle(false)
    expect(evaluateProjection(plan).ok).toBe(true)
    expect(plan.rmd!.accounts.ira!.startAge).toBe('')
    model().accounts[0]!.fields[0]!.onChange('73')
    model().factorFields[1]!.onChange('10')
    model().toggle(true)
    const result = evaluateProjection(plan)
    if (!result.ok) throw new Error(JSON.stringify(result.errors))
    expect(result.projection.rmds![0]!.requiredCents).toBe(2_650_000)
    removeAccount(plan, 'ira')
    expect(plan.rmd!.accounts.ira).toBeUndefined()
    expect(evaluateProjection(plan).ok).toBe(true)
  })

  it('rejects malformed or unknown RMD file fields but retains unfinished string inputs', () => {
    const plan = example()
    plan.rmd!.factors[0]!.divisor = ''
    const saved = serializePlanFile(plan)
    if (!saved.ok) throw new Error(saved.error)
    expect(parsePlanFile(saved.value).ok).toBe(true)
    const malformed: unknown = { ...plan, rmd: { ...plan.rmd, unknown: true } }
    const load = (plan: unknown) =>
      parsePlanFile(
        JSON.stringify({
          format: planFileFormat,
          version: planFileVersion,
          plan,
        }),
      )
    expect(load(malformed).ok).toBe(false)
    expect(
      load({
        ...plan,
        rmd: { ...plan.rmd, factors: [{ age: 73, divisor: 26.5 }] },
      }).ok,
    ).toBe(false)
  })
})
