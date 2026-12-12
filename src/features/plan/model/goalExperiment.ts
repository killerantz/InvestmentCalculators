import { assessBalanceGoal } from '../../../domain/plan'
import {
  formatMoney,
  parseMoney,
  parsePercentage,
} from '../../../shared/numbers'
import { emptyChange, inheritedSettings, type PlanDraft } from './draft'
import { evaluatePlan } from './evaluate'
import { evaluateProjection } from './evaluateProjection'
import { financeDraft } from './financeDraft'
import {
  strategyComparisonView,
  type StrategyResult,
} from './strategyComparison'

export type GoalExperimentDraft = {
  id: string
  label: string
  goalId: string
  accountId: string
  phaseId: string
  extraSavings: string
  spendingReduction: string
  targetMonth: string
  savingsLimit: string
}

function moneyInput(cents: number): string {
  const amount = BigInt(cents)
  return `${amount / 100n}.${String(amount % 100n).padStart(2, '0')}`
}

export function newGoalExperiment(
  plan: PlanDraft,
  id: string,
): GoalExperimentDraft {
  const goal = plan.goals?.find(
    (item) => item.enabled && item.kind === 'balance',
  )
  return {
    id,
    label: `Goal experiment ${(plan.goalExperiments?.length ?? 0) + 1}`,
    goalId: goal?.id ?? '',
    accountId:
      goal?.accountIds.find((key) =>
        plan.accounts.some((account) => account.id === key),
      ) ?? '',
    phaseId: plan.phases[0]?.id ?? '',
    extraSavings: '0',
    spendingReduction: '0',
    targetMonth: '',
    savingsLimit: '',
  }
}

/** Change existing phase settings only; preserve phase boundaries and transfer timing. */
export function goalExperimentPlan(
  base: PlanDraft,
  experiment: GoalExperimentDraft,
) {
  const schedule = evaluatePlan(base)
  if (!schedule.ok)
    return {
      ok: false as const,
      errors: schedule.errors.map((error) => `${error.path}: ${error.message}`),
    }
  const goal = base.goals?.find((item) => item.id === experiment.goalId)
  if (!goal || !goal.enabled || goal.kind !== 'balance')
    return {
      ok: false as const,
      errors: ['Choose an included dated balance goal.'],
    }
  if (!experiment.label.trim())
    return { ok: false as const, errors: ['Enter an experiment name.'] }
  if (!goal.label.trim())
    return {
      ok: false as const,
      errors: ['Enter a name for the selected goal.'],
    }
  const amount = parseMoney(goal.amount)
  const extra = parseMoney(experiment.extraSavings)
  const reduction = parsePercentage(experiment.spendingReduction)
  const errors: string[] = []
  if (!amount.ok) errors.push(`Goal target: ${amount.error}`)
  if (!extra.ok) errors.push(`Extra monthly savings: ${extra.error}`)
  if (!reduction.ok || reduction.value < 0 || reduction.value > 1)
    errors.push(
      'Baseline spending reduction must be a percentage from 0 to 100.',
    )
  const index = base.phases.findIndex(
    (phase) => phase.id === experiment.phaseId,
  )
  if (index < 0) errors.push('Select an existing savings phase.')
  if (
    !base.accounts.some((account) => account.id === experiment.accountId) ||
    !goal.accountIds.includes(experiment.accountId)
  )
    errors.push('Choose an existing account included in the selected goal.')
  if (errors.length || !extra.ok || !amount.ok || !reduction.ok)
    return { ok: false as const, errors }
  const plan = structuredClone(base)
  plan.label = experiment.label.trim()
  delete plan.goalExperiments
  const changedGoal = plan.goals?.find((item) => item.id === goal.id)
  if (!changedGoal) throw new Error('The copied goal must exist.')
  changedGoal.targetMonth =
    experiment.targetMonth.trim() || goal.targetMonth.trim()
  if (
    !/^[0-9]{4}-(0[1-9]|1[0-2])$/.test(changedGoal.targetMonth) ||
    changedGoal.targetMonth < base.startMonth.trim() ||
    changedGoal.targetMonth >= schedule.plan.endMonthExclusive
  )
    return {
      ok: false as const,
      errors: [
        'Choose a target month (YYYY-MM) within the existing plan horizon.',
      ],
    }

  if (extra.value > 0) {
    const compiled = schedule.plan.phases[index]!
    if (compiled.startMonth > changedGoal.targetMonth)
      return {
        ok: false as const,
        errors: [
          'The savings phase starts after the target month. Choose an earlier phase.',
        ],
      }
    const original = parseMoney(
      inheritedSettings(base, index + 1, experiment.accountId).contribution,
    )
    if (!original.ok) return { ok: false as const, errors: [original.error] }
    const increased = original.value + extra.value
    if (!Number.isSafeInteger(increased))
      return {
        ok: false as const,
        errors: ['Combined monthly savings exceed the supported cent range.'],
      }
    const phase = plan.phases[index]!
    phase.changes[experiment.accountId] ??= emptyChange()
    phase.changes[experiment.accountId]!.contribution = moneyInput(increased)
    const next = plan.phases[index + 1]
    if (next && next.changes[experiment.accountId]?.contribution == null) {
      next.changes[experiment.accountId] ??= emptyChange()
      next.changes[experiment.accountId]!.contribution = inheritedSettings(
        base,
        index + 2,
        experiment.accountId,
      ).contribution
    }
  }
  if (reduction.value > 0) {
    plan.finance ??= financeDraft(plan)
    const reduce = (value: string, context: string) => {
      const parsed = parseMoney(value)
      if (!parsed.ok) {
        errors.push(`${context}: ${parsed.error}`)
        return value
      }
      return moneyInput(Math.round(parsed.value * (1 - reduction.value)))
    }
    plan.finance.spending = reduce(plan.finance.spending, 'Initial spending')
    for (const phase of plan.phases)
      if (phase.cashFlow?.spending != null)
        phase.cashFlow.spending = reduce(
          phase.cashFlow.spending,
          `${phase.label} spending`,
        )
  }
  return errors.length
    ? { ok: false as const, errors }
    : { ok: true as const, plan, goal: changedGoal, targetCents: amount.value }
}

function projectExperiment(base: PlanDraft, experiment: GoalExperimentDraft) {
  const changed = goalExperimentPlan(base, experiment)
  if (!changed.ok) return changed
  const outcome = evaluateProjection(changed.plan)
  if (!outcome.ok)
    return {
      ok: false as const,
      errors: outcome.errors.map((error) => `${error.path}: ${error.message}`),
    }
  const assessment = assessBalanceGoal(outcome.projection, {
    kind: 'balance',
    accountIds: changed.goal.accountIds,
    targetCents: changed.targetCents,
    targetMonth: changed.goal.targetMonth,
  })
  if (!assessment.ok) return { ok: false as const, errors: [assessment.reason] }
  const result: StrategyResult = {
    id: 'experiment',
    label: changed.plan.label,
    draft: changed.plan,
    projection: outcome.projection,
  }
  return { ok: true as const, result, assessment }
}

export function compareGoalExperiment(
  base: PlanDraft,
  experiment: GoalExperimentDraft,
) {
  const original = evaluateProjection(base)
  if (!original.ok)
    return {
      ok: false as const,
      errors: original.errors.map(
        (error) => `Base: ${error.path}: ${error.message}`,
      ),
    }
  const changed = projectExperiment(base, experiment)
  if (!changed.ok) return changed
  const results: StrategyResult[] = [
    {
      id: 'base',
      label: `Base: ${base.label}`,
      draft: base,
      projection: original.projection,
    },
    changed.result,
  ]
  return {
    ok: true as const,
    results,
    assessment: changed.assessment,
    draft: changed.result.draft,
  }
}

export function goalExperimentView(results: readonly StrategyResult[]) {
  const view = strategyComparisonView(results, 'balance')
  return {
    goals: view.goals,
    summary: {
      ...view.summary,
      caption: 'Base versus goal experiment (nominal dollars unless labeled)',
    },
    chart: {
      ...view.chart,
      title: 'Base versus goal experiment: projected assets',
    },
    contributions: {
      caption: 'External savings added to the plan',
      columns: ['Scenario', 'Total external savings contributions'],
      rows: results.map((item) => ({
        id: item.id,
        cells: [
          item.label,
          formatMoney(item.projection.totals.externalContributionsCents),
        ],
      })),
    },
  }
}

/** Find a tested, target-meeting candidate within an entered cap, not a financial optimum. */
export function estimateGoalSavings(
  base: PlanDraft,
  experiment: GoalExperimentDraft,
) {
  const cap = parseMoney(experiment.savingsLimit)
  if (!cap.ok)
    return {
      ok: false as const,
      errors: [`Maximum extra monthly savings: ${cap.error}`],
    }
  const trial = (cents: number) =>
    projectExperiment(base, { ...experiment, extraSavings: moneyInput(cents) })
  const zero = trial(0)
  if (!zero.ok) return zero
  if (zero.assessment.met)
    return {
      ok: true as const,
      found: true,
      amount: '0.00',
      message:
        'No extra monthly savings are needed to meet this goal in the tested experiment with its spending and date changes. Other goals and shortfalls still need review.',
    }
  const ceiling = trial(cap.value)
  if (!ceiling.ok) return ceiling
  if (!ceiling.assessment.met)
    return {
      ok: true as const,
      found: false,
      amount: null,
      message: `At your ${formatMoney(cap.value)} monthly cap, the selected goal is ${formatMoney(-ceiling.assessment.marginCents)} below target. No target-meeting estimate was found. This is not a proof that every lower amount fails.`,
    }
  let low = 0
  let high = cap.value
  while (high - low > 1) {
    const middle = low + Math.floor((high - low) / 2)
    const candidate = trial(middle)
    if (!candidate.ok) return candidate
    if (candidate.assessment.met) high = middle
    else low = middle
  }
  const verified = trial(high)
  if (!verified.ok) return verified
  if (!verified.assessment.met)
    return {
      ok: false as const,
      errors: [
        'The estimated amount did not pass final projection verification. No estimate was applied.',
      ],
    }
  return {
    ok: true as const,
    found: true,
    amount: moneyInput(high),
    message: `Tested extra savings: ${formatMoney(high)} per month during the selected phase. The goal has a projected ${formatMoney(verified.assessment.marginCents)} surplus at ${verified.assessment.measuredAt}. This is a verified candidate, not a guaranteed minimum, recommendation or affordability check.`,
  }
}
