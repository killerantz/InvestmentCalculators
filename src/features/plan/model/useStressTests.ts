import { useMemo, useRef, useState } from 'react'
import { planContainsId, type PlanDraft } from './draft'
import { editorField, type EditorField } from './editorFields'
import {
  largeExpenseIdeas,
  newStress,
  stressKinds,
  type StressDraft,
} from './stressDraft'
import { compareStress, stressComparisonView } from './stressComparison'
import { usePlanReport } from './usePlanReport'

export function useStressTests(
  plan: PlanDraft | undefined,
  update: (edit: (draft: PlanDraft) => void) => void,
) {
  const sequence = useRef(0)
  const [selected, setSelected] = useState('')
  const [expenseIdea, setExpenseIdea] = useState(largeExpenseIdeas[0]!)
  const [metric, setMetric] = useState<'balance' | 'growth' | 'tax'>('balance')
  const [detailId, setDetailId] = useState('original:base')
  const [showDetails, setShowDetails] = useState(false)
  const [calculated, setCalculated] = useState<{
    plan: PlanDraft
    stressId: string
    outcome: ReturnType<typeof compareStress>
  } | null>(null)
  const stress =
    plan?.stresses?.find((item) => item.id === selected) ?? plan?.stresses?.[0]
  const outcome =
    calculated?.plan === plan && calculated?.stressId === stress?.id
      ? calculated?.outcome
      : null
  const view = useMemo(
    () => (outcome?.ok ? stressComparisonView(outcome, metric) : null),
    [outcome, metric],
  )
  const detail = outcome?.ok
    ? (outcome.results.find((item) => item.id === detailId) ??
      outcome.results[0])
    : undefined
  const report = usePlanReport(
    showDetails && detail ? detail.projection : null,
    detail?.draft,
  )
  if (!plan) return null
  const currentPlan = plan
  function id(prefix: string) {
    let value: string
    do {
      value = `${prefix}-${++sequence.current}`
    } while (planContainsId(currentPlan, value))
    return value
  }
  function edit(change: (stress: StressDraft) => void) {
    update((draft) => {
      const current = draft.stresses?.find((item) => item.id === stress?.id)
      if (!current) throw new Error('Select an existing stress scenario.')
      change(current)
    })
  }
  const field = (
    key: keyof Pick<
      StressDraft,
      | 'label'
      | 'startYear'
      | 'decline'
      | 'recovery'
      | 'inflationPoints'
      | 'spendingPoints'
      | 'extraYears'
    >,
    label: string,
    help: string,
  ): EditorField => ({
    ...editorField(
      key,
      label,
      stress?.[key] ?? '',
      (value) =>
        edit((item) => {
          item[key] = value
        }),
      undefined,
      key !== 'label',
    ),
    help,
  })
  return {
    selected: stress?.id ?? '',
    select: (value: string) => {
      if (!plan.stresses?.some((item) => item.id === value))
        throw new Error('Unknown stress scenario.')
      setSelected(value)
    },
    options: (plan.stresses ?? []).map((item) => ({
      value: item.id,
      label: item.label || 'Unnamed stress',
    })),
    addButtons: stressKinds.map((kind) => ({
      ...kind,
      add: () => {
        const key = id('stress')
        update((draft) => {
          draft.stresses ??= []
          draft.stresses.push(newStress(draft, key, kind.value))
        })
        setSelected(key)
      },
    })),
    kind: stress?.kind,
    fields: stress
      ? [
          field(
            'label',
            'Stress scenario name',
            'Saved with this plan. This scenario does not change the original assumptions.',
          ),
          ...(stress.kind === 'downturn'
            ? [
                field(
                  'startYear',
                  'Downturn starting projection year',
                  'Year 1 starts at the plan start, not necessarily January. The decline and recovery each last 12 months. Both years must fit within the plan.',
                ),
                field(
                  'decline',
                  'Downturn-year total return (%)',
                  'Illustrative -20% means the selected accounts lose 20% over a full year before fees and cash flows. Applied smoothly through equivalent monthly rates, not an instant crash. This replaces their account and phase return assumptions during that year.',
                ),
                field(
                  'recovery',
                  'Following-year total return (%)',
                  'A positive return is not a guaranteed recovery to the old balance. For example, -20% then +10% leaves an untouched investment 12% lower. Normal phase returns resume after these two years.',
                ),
              ]
            : []),
          ...(stress.kind === 'inflation'
            ? [
                field(
                  'inflationPoints',
                  'Additional reporting inflation (percentage points)',
                  'Added to the base reporting inflation. For example, 2 raises 3% to 5%. Changes purchasing-power reporting, not account returns or tax brackets.',
                ),
                field(
                  'spendingPoints',
                  'Additional baseline spending escalation (percentage points)',
                  'Added to the initial baseline spending increase and every explicit phase increase. Does not change starting spending, individual scheduled expenses, income increases, or tax-rule amounts.',
                ),
              ]
            : []),
          ...(stress.kind === 'longevity'
            ? [
                field(
                  'extraYears',
                  'Additional planning years',
                  'Extends the existing plan; it does not delay retirement. Final phase settings continue. Explicitly dated expenses, incomes, tax rules and conversion end dates retain their existing timing. The total horizon cannot exceed 100 years.',
                ),
              ]
            : []),
        ]
      : [],
    accounts: plan.accounts.map((account) => ({
      id: account.id,
      label: account.label,
      checked: stress?.accountIds.includes(account.id) ?? false,
      toggle: (checked: boolean) =>
        edit((item) => {
          item.accountIds = checked
            ? [...new Set([...item.accountIds, account.id])]
            : item.accountIds.filter((id) => id !== account.id)
        }),
    })),
    missingAccounts:
      stress?.kind === 'downturn'
        ? stress.accountIds.filter(
            (id) => !plan.accounts.some((account) => account.id === id),
          )
        : [],
    clearMissing: () =>
      edit((item) => {
        item.accountIds = item.accountIds.filter((id) =>
          plan.accounts.some((account) => account.id === id),
        )
      }),
    expenses: (stress?.expenses ?? []).map((expense) => ({
      id: expense.id,
      label: expense.label || 'Unnamed expense',
      enabled: expense.enabled,
      toggle: (enabled: boolean) =>
        edit((item) => {
          const target = item.expenses.find((value) => value.id === expense.id)
          if (!target) throw new Error('Missing stress expense.')
          target.enabled = enabled
        }),
      remove: () =>
        edit((item) => {
          item.expenses = item.expenses.filter(
            (value) => value.id !== expense.id,
          )
        }),
      fields: [
        [
          'label',
          'Potential expense name',
          'Use a distinct name. Only included expenses are added to this stress case, not to the original plan.',
        ],
        [
          'amount',
          'Potential expense amount ($)',
          'Enter nominal dollars at the event date. No price estimate is supplied. Do not duplicate a cost already included in base spending or scheduled expenses.',
        ],
        [
          'year',
          'Expense projection year',
          'Year 1 begins at the planning start. This is a relative year, not a calendar year or age.',
        ],
        [
          'month',
          'Month within projection year (1-12)',
          'The whole cost is requested once in this month. Multiple included expenses can land together to test a combined cash need.',
        ],
      ].map(([key, label, help]) => {
        if (
          key !== 'label' &&
          key !== 'amount' &&
          key !== 'year' &&
          key !== 'month'
        )
          throw new Error('Unknown stress expense field.')
        return {
          ...editorField(
            `${expense.id}-${key}`,
            label!,
            expense[key],
            (value) =>
              edit((item) => {
                const target = item.expenses.find(
                  (value) => value.id === expense.id,
                )
                if (!target) throw new Error('Missing stress expense.')
                target[key] = value
              }),
            undefined,
            key !== 'label',
          ),
          help: help!,
        }
      }),
    })),
    expenseIdea,
    expenseIdeas: largeExpenseIdeas.map((label) => ({ value: label, label })),
    setExpenseIdea: (value: string) => {
      if (!largeExpenseIdeas.includes(value))
        throw new Error('Unknown expense idea.')
      setExpenseIdea(value)
    },
    addExpense: () => {
      const key = id('stress-cost')
      edit((item) => {
        let label = expenseIdea
        let number = 2
        while (item.expenses.some((expense) => expense.label === label))
          label = `${expenseIdea} ${number++}`
        item.expenses.push({
          id: key,
          label,
          enabled: true,
          amount: '',
          year: '1',
          month: '1',
        })
      })
    },
    duplicate: () => {
      if (!stress) throw new Error('Select a stress scenario.')
      const key = id('stress')
      update((draft) => {
        draft.stresses ??= []
        draft.stresses.push({
          ...structuredClone(stress),
          id: key,
          label: `${stress.label} copy`,
        })
      })
      setSelected(key)
    },
    remove: () => {
      if (!stress) throw new Error('Select a stress scenario.')
      update((draft) => {
        draft.stresses = (draft.stresses ?? []).filter(
          (item) => item.id !== stress?.id,
        )
      })
      setSelected('')
    },
    calculate: () => {
      if (!stress) throw new Error('Select a stress scenario.')
      setCalculated({
        plan,
        stressId: stress.id,
        outcome: compareStress(plan, stress),
      })
    },
    errors: outcome && !outcome.ok ? outcome.errors : [],
    stale:
      calculated !== null &&
      (calculated.plan !== plan || calculated.stressId !== stress?.id),
    view,
    metric,
    metricOptions: [
      { value: 'balance', label: 'Assets over time' },
      { value: 'growth', label: 'Cumulative growth' },
      { value: 'tax', label: 'Cumulative estimated tax' },
    ],
    setMetric: (value: string) => {
      if (value !== 'balance' && value !== 'growth' && value !== 'tax')
        throw new Error('Unknown stress chart measure.')
      setMetric(value)
    },
    showDetails,
    setShowDetails,
    report,
    detailId: detail?.id ?? '',
    detailLabel: detail?.label ?? '',
    detailOptions: outcome?.ok
      ? outcome.results.map((item) => ({ value: item.id, label: item.label }))
      : [],
    setDetail: setDetailId,
  }
}
export type StressTestsModel = NonNullable<ReturnType<typeof useStressTests>>
