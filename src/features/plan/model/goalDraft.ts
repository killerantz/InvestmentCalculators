import {
  assessBalanceGoal,
  type BalanceGoal,
  type PlanProjection,
} from '../../../domain/plan'
import { formatMoney, parseMoney } from '../../../shared/numbers'
import type { PlanDraft } from './draft'

export type GoalDraft = {
  id: string
  label: string
  enabled: boolean
  kind: BalanceGoal['kind']
  amount: string
  targetMonth: string
  accountIds: string[]
}

export type ReminderDraft = {
  id: string
  label: string
  notes: string
  reviewDate: string
  completed: boolean
}

export const goalKinds = [
  { value: 'balance', label: 'Dated balance target' },
  { value: 'reserve', label: 'Minimum reserve' },
  { value: 'legacy', label: 'End-of-plan legacy cushion' },
] as const

export function newGoal(
  plan: PlanDraft,
  id: string,
  kind: GoalDraft['kind'],
): GoalDraft {
  return {
    id,
    label: goalKinds.find((item) => item.value === kind)!.label,
    kind,
    enabled: true,
    amount: '',
    targetMonth: '',
    accountIds: plan.accounts
      .filter((account) => kind !== 'reserve' || account.kind === 'savings')
      .map((account) => account.id),
  }
}

export function goalResultsView(
  results: readonly {
    id: string
    label: string
    draft: PlanDraft
    projection: PlanProjection
  }[],
) {
  return {
    caption:
      'Goal assessments (nominal dollars, before future withdrawal taxes)',
    columns: [
      'Goal',
      'Scenario / strategy',
      'Selected accounts',
      'Target',
      'Status',
      'Measured balance / lowest reserve',
      'Surplus / gap',
      'Measurement month',
      'First reserve breach',
      'Review',
    ],
    rows: results.flatMap((result) =>
      (result.draft.goals ?? []).map((goal) => {
        const amount = parseMoney(goal.amount)
        const assessment = !goal.enabled
          ? {
              ok: false as const,
              reason: 'Excluded from assessment; draft retained.',
            }
          : !goal.label.trim()
            ? { ok: false as const, reason: 'Enter a goal name.' }
            : !amount.ok
              ? { ok: false as const, reason: amount.error }
              : assessBalanceGoal(result.projection, {
                  kind: goal.kind,
                  targetCents: amount.value,
                  accountIds: goal.accountIds,
                  targetMonth: goal.targetMonth.trim(),
                })
        return {
          id: `${result.id}:${goal.id}`,
          cells: [
            goal.label || 'Unnamed goal',
            result.label,
            goal.accountIds
              .map(
                (id) =>
                  result.draft.accounts.find((account) => account.id === id)
                    ?.label ?? `Removed account (${id})`,
              )
              .join(', ') || 'None selected',
            amount.ok ? formatMoney(amount.value) : 'Not entered / invalid',
            !goal.enabled
              ? 'Excluded'
              : !assessment.ok
                ? 'Not assessed'
                : assessment.met
                  ? 'Target met in projection'
                  : 'Below target in projection',
            assessment.ok ? formatMoney(assessment.balanceCents) : '-',
            assessment.ok
              ? `${assessment.marginCents >= 0 ? '+' : ''}${formatMoney(assessment.marginCents)}`
              : '-',
            assessment.ok ? assessment.measuredAt : '-',
            assessment.ok ? (assessment.firstBreach ?? 'None') : '-',
            !assessment.ok
              ? assessment.reason
              : goal.kind === 'reserve'
                ? 'Lowest opening/month-end balance across this result; intramonth dips are not tested.'
                : goal.kind === 'legacy'
                  ? "Uses this result's final month, including longevity extensions; not an after-tax estate value."
                  : 'Checks the target month-end, not an earlier temporary crossing.',
          ],
        }
      }),
    ),
  }
}

export const commonReminders = [
  {
    label: 'Review assumptions and account balances',
    notes:
      'Compare entered balances, returns, fees, income and spending with your current records. Revisit the plan after household changes and try less favorable assumptions.',
  },
  {
    label: 'Review reserves and overlapping goals',
    notes:
      'Choose a reserve target that reflects your own circumstances. Accounts can support multiple displayed goals, but that does not make the same money available to spend twice. A goal does not protect funds from withdrawals.',
  },
  {
    label: 'Review major and irregular costs',
    notes:
      'Consider vehicles, home repairs, appliances, moving, family support, insurance deductibles and other relevant costs. Avoid entering the same cost as baseline spending, a scheduled expense and a stress expense.',
  },
  {
    label: 'Review healthcare and coverage transitions',
    notes:
      'Check coverage options, premiums, out-of-pocket costs, dental/vision/hearing costs and possible care needs. Verify applicable enrollment dates with the program or provider; this planner does not determine coverage or eligibility.',
  },
  {
    label: 'Review account access and benefit timing',
    notes:
      'Confirm withdrawal restrictions, penalties, benefit estimates and timing with the account provider or official program. Account labels and life-phase names do not verify eligibility.',
  },
  {
    label: 'Review tax assumptions and conversion comparisons',
    notes:
      'Check the applicable tax year, brackets, deductions, expiration dates, RMD assumptions and taxes omitted from this model. Compare withdrawal and conversion scenarios without treating the projection as a filing calculation.',
  },
  {
    label: 'Review beneficiaries and estate documents',
    notes:
      'Check whether beneficiary designations, account ownership, wills, powers of attorney and healthcare directives reflect your intentions. An ending balance target is not an estate, inheritance-tax or legal analysis.',
  },
  {
    label: 'Review investment risk, fees and plan files',
    notes:
      'Review diversification, liquidity and fees in the underlying holdings; account types do not reveal investment risk. Save the updated plan privately and keep a backup. This app has no autosave or external reminders.',
  },
] as const

export function reminderDateError(value: string): string | undefined {
  if (value === '') return undefined
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value)
  if (match) {
    const year = Number(match[1]),
      month = Number(match[2]),
      day = Number(match[3])
    const leap = year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0)
    const days = [31, leap ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31]
    if (
      year > 0 &&
      month >= 1 &&
      month <= 12 &&
      day >= 1 &&
      day <= days[month - 1]!
    )
      return undefined
  }
  return 'Enter a real calendar date as YYYY-MM-DD, or leave it blank.'
}

export function reminderStatus(reminder: ReminderDraft, today: string): string {
  if (reminderDateError(reminder.reviewDate))
    return 'Review date needs correction'
  if (reminder.completed) return 'Reviewed'
  if (!reminder.reviewDate) return 'No review date'
  return reminder.reviewDate <= today ? 'Review due' : 'Review scheduled'
}
