import { useMemo, useRef, useState } from 'react'
import type { PlanDraft } from './draft'
import { newStrategy, type StrategyDraft } from './strategyDraft'
import { strategyEditor } from './strategyEditor'
import { compareStrategies, strategyComparisonView } from './strategyComparison'
import { usePlanReport } from './usePlanReport'

export function usePlanComparison(
  plan: PlanDraft | undefined,
  update: (edit: (draft: PlanDraft) => void) => void,
) {
  const sequence = useRef(0)
  const [calculated, setCalculated] = useState<{
    plan: PlanDraft
    outcome: ReturnType<typeof compareStrategies>
  } | null>(null)
  const [metric, setMetric] = useState<'balance' | 'growth' | 'tax'>('balance')
  const [detailId, setDetailId] = useState('base')
  const [showDetails, setShowDetails] = useState(false)
  const outcome = calculated?.plan === plan ? calculated?.outcome : null
  const results = outcome?.ok ? outcome.results : null
  const detail =
    results?.find((result) => result.id === detailId) ?? results?.[0]
  const report = usePlanReport(
    showDetails && detail ? detail.projection : null,
    detail?.draft,
  )
  const view = useMemo(
    () => (results ? strategyComparisonView(results, metric) : null),
    [results, metric],
  )
  if (!plan) return null
  function editStrategy(id: string, edit: (draft: StrategyDraft) => void) {
    update((draft) => {
      const strategy = draft.strategies?.find((item) => item.id === id)
      if (!strategy) throw new Error('The strategy being edited must exist.')
      edit(strategy)
    })
  }
  function nextId(draft: PlanDraft) {
    let id: string
    do {
      id = `strategy-${++sequence.current}`
    } while (draft.strategies?.some((item) => item.id === id))
    return id
  }
  return {
    strategies: (plan.strategies ?? []).map((strategy) => ({
      ...strategyEditor(plan, strategy, (edit) =>
        editStrategy(strategy.id, edit),
      ),
      id: strategy.id,
      label: strategy.label || 'Unnamed strategy',
      duplicate: () =>
        update((draft) => {
          draft.strategies ??= []
          draft.strategies.push({
            ...structuredClone(strategy),
            id: nextId(draft),
            label: `${strategy.label} copy`,
          })
        }),
      remove: () =>
        update((draft) => {
          draft.strategies = (draft.strategies ?? []).filter(
            (item) => item.id !== strategy.id,
          )
        }),
    })),
    add: () =>
      update((draft) => {
        const strategy = newStrategy(draft, nextId(draft))
        draft.strategies ??= []
        draft.strategies.push(strategy)
      }),
    calculate: () => setCalculated({ plan, outcome: compareStrategies(plan) }),
    errors: outcome && !outcome.ok ? outcome.errors : [],
    stale: calculated !== null && calculated.plan !== plan,
    view,
    metric,
    metricOptions: [
      { value: 'balance', label: 'Ending assets over time' },
      { value: 'growth', label: 'Cumulative investment growth' },
      { value: 'tax', label: 'Cumulative estimated tax' },
    ],
    setMetric: (value: string) => {
      if (value !== 'balance' && value !== 'growth' && value !== 'tax')
        throw new Error('Unsupported comparison chart.')
      setMetric(value)
    },
    taxesEnabled: plan.taxes?.enabled ?? false,
    showDetails,
    setShowDetails,
    detailId: detail?.id ?? 'base',
    detailOptions:
      results?.map((result) => ({ value: result.id, label: result.label })) ??
      [],
    setDetail: setDetailId,
    report,
  }
}

export type PlanComparisonModel = NonNullable<
  ReturnType<typeof usePlanComparison>
>
