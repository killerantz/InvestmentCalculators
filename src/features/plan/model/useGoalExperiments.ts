import { useMemo, useRef, useState } from 'react'
import { planContainsId, type PlanDraft } from './draft'
import { editorField, type EditorField } from './editorFields'
import {
  compareGoalExperiment,
  estimateGoalSavings,
  goalExperimentView,
  newGoalExperiment,
  type GoalExperimentDraft,
} from './goalExperiment'

export function useGoalExperiments(
  plan: PlanDraft | undefined,
  update: (edit: (draft: PlanDraft) => void) => void,
  addPlan: (draft: PlanDraft) => void,
) {
  const sequence = useRef(0)
  const [selected, setSelected] = useState('')
  const [calculated, setCalculated] = useState<{
    plan: PlanDraft
    experimentId: string
    outcome: ReturnType<typeof compareGoalExperiment>
  } | null>(null)
  const [estimated, setEstimated] = useState<{
    plan: PlanDraft
    experimentId: string
    outcome: ReturnType<typeof estimateGoalSavings>
  } | null>(null)
  const experiment =
    plan?.goalExperiments?.find((item) => item.id === selected) ??
    plan?.goalExperiments?.[0]
  const outcome =
    calculated?.plan === plan && calculated?.experimentId === experiment?.id
      ? calculated?.outcome
      : null
  const estimate =
    estimated?.plan === plan && estimated?.experimentId === experiment?.id
      ? estimated?.outcome
      : null
  const view = useMemo(
    () => (outcome?.ok ? goalExperimentView(outcome.results) : null),
    [outcome],
  )
  if (!plan) return null
  const currentPlan = plan
  function id() {
    let value: string
    do {
      value = `goal-experiment-${++sequence.current}`
    } while (planContainsId(currentPlan, value))
    return value
  }
  function edit(change: (item: GoalExperimentDraft) => void) {
    update((draft) => {
      const current = draft.goalExperiments?.find(
        (item) => item.id === experiment?.id,
      )
      if (!current) throw new Error('Select an existing goal experiment.')
      change(current)
    })
  }
  const goals = (plan.goals ?? []).filter(
    (item) => item.enabled && item.kind === 'balance',
  )
  const goal = goals.find((item) => item.id === experiment?.goalId)
  const field = (
    key: keyof Omit<GoalExperimentDraft, 'id'>,
    label: string,
    help: string,
    numeric = false,
    options?: readonly { value: string; label: string }[],
  ): EditorField => ({
    ...editorField(
      `experiment-${key}`,
      label,
      experiment?.[key] ?? '',
      (value) =>
        edit((item) => {
          item[key] = value
        }),
      options,
      numeric,
    ),
    help,
  })
  return {
    selected: experiment?.id ?? '',
    select: (value: string) => {
      if (!plan.goalExperiments?.some((item) => item.id === value))
        throw new Error('Select an existing goal experiment.')
      setSelected(value)
    },
    options: (plan.goalExperiments ?? []).map((item) => ({
      value: item.id,
      label: item.label || 'Unnamed experiment',
    })),
    canAdd: goals.length > 0,
    add: () => {
      const key = id()
      update((draft) => {
        draft.goalExperiments ??= []
        draft.goalExperiments.push(newGoalExperiment(draft, key))
      })
      setSelected(key)
    },
    duplicate: () => {
      if (!experiment) throw new Error('Select an existing goal experiment.')
      const key = id()
      update((draft) => {
        draft.goalExperiments ??= []
        draft.goalExperiments.push({
          ...structuredClone(experiment),
          id: key,
          label: `${experiment.label} copy`,
        })
      })
      setSelected(key)
    },
    remove: () => {
      if (!experiment) throw new Error('Select an existing goal experiment.')
      update((draft) => {
        draft.goalExperiments = (draft.goalExperiments ?? []).filter(
          (item) => item.id !== experiment.id,
        )
      })
      setSelected('')
    },
    fields: experiment
      ? [
          field(
            'label',
            'Experiment name',
            'Saved separately from the active plan assumptions.',
          ),
          field(
            'goalId',
            'Dated goal to explore',
            'Choose an included dated balance goal. All goals still appear in the comparison.',
            false,
            [
              { value: '', label: 'Choose a dated goal' },
              ...goals.map((item) => ({
                value: item.id,
                label: item.label || 'Unnamed goal',
              })),
            ],
          ),
          field(
            'accountId',
            'Account for extra savings',
            'Must be one of the accounts measured by this goal. No contribution-limit, deduction, eligibility or affordability checks are made.',
            false,
            [
              { value: '', label: 'Choose an account' },
              ...plan.accounts
                .filter((account) => goal?.accountIds.includes(account.id))
                .map((account) => ({
                  value: account.id,
                  label: account.label,
                })),
            ],
          ),
          field(
            'phaseId',
            'Phase for extra savings',
            'Extra contributions run for this entire existing phase, even if the target date falls before its end. Other phases retain their original savings settings.',
            false,
            [
              { value: '', label: 'Choose a phase' },
              ...plan.phases.map((phase) => ({
                value: phase.id,
                label: phase.label,
              })),
            ],
          ),
          field(
            'extraSavings',
            'Extra monthly external savings ($)',
            "Added to the selected account's existing monthly savings during that phase. Enter 0 to test only spending or date changes.",
            true,
          ),
          field(
            'spendingReduction',
            'Baseline spending reduction (%)',
            'From 0 to 100. Reduces initial and explicit phase baseline amounts throughout the plan. Their escalation rates stay unchanged. Individually scheduled expenses are not reduced.',
            true,
          ),
          field(
            'targetMonth',
            'Experiment target month (YYYY-MM, optional)',
            "Blank keeps the goal's current date. Changes only this goal in the experiment; it does not change retirement, phases or the planning horizon.",
          ),
        ]
      : [],
    limitFields: experiment
      ? [
          field(
            'savingsLimit',
            'Maximum extra monthly savings to test ($)',
            'Your cap, not a recommended budget. The estimator holds spending and date changes fixed, tests savings from zero to this cap and verifies a target-meeting candidate. It ignores the current extra-savings entry.',
            true,
          ),
        ]
      : [],
    calculate: () => {
      if (!experiment) throw new Error('Select an existing goal experiment.')
      setCalculated({
        plan,
        experimentId: experiment.id,
        outcome: compareGoalExperiment(plan, experiment),
      })
    },
    estimate: () => {
      if (!experiment) throw new Error('Select an existing goal experiment.')
      setEstimated({
        plan,
        experimentId: experiment.id,
        outcome: estimateGoalSavings(plan, experiment),
      })
    },
    estimateMessage: estimate?.ok ? estimate.message : '',
    estimateFound: estimate?.ok && estimate.found,
    useEstimate: () => {
      if (!estimate?.ok || !estimate.found || estimate.amount === null)
        throw new Error('Calculate a current target-meeting estimate first.')
      const amount = estimate.amount
      edit((item) => {
        item.extraSavings = amount
      })
    },
    keep: () => {
      if (!outcome?.ok)
        throw new Error('Calculate a valid current experiment first.')
      addPlan(structuredClone(outcome.draft))
    },
    errors: [
      ...(outcome && !outcome.ok ? outcome.errors : []),
      ...(estimate && !estimate.ok ? estimate.errors : []),
    ],
    stale:
      !!experiment && !outcome && !estimate && (!!calculated || !!estimated),
    view,
  }
}
export type GoalExperimentsModel = NonNullable<
  ReturnType<typeof useGoalExperiments>
>
