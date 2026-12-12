import type { ReturnPeriod } from '../../../domain/plan'
import { parseMoney, parsePercentage } from '../../../shared/numbers'
import { evaluatePlan } from './evaluate'
import { financeDraft, newExpense } from './financeDraft'
import type { PlanDraft } from './draft'

export type StressKind = 'downturn' | 'inflation' | 'expense' | 'longevity'
export type StressExpenseDraft = {
  id: string
  label: string
  enabled: boolean
  amount: string
  year: string
  month: string
}
export type StressDraft = {
  id: string
  label: string
  kind: StressKind
  accountIds: string[]
  startYear: string
  decline: string
  recovery: string
  inflationPoints: string
  spendingPoints: string
  extraYears: string
  expenses: StressExpenseDraft[]
}

export const stressKinds: { value: StressKind; label: string }[] = [
  { value: 'downturn', label: 'Early downturn and recovery' },
  { value: 'inflation', label: 'Higher inflation and spending increases' },
  { value: 'expense', label: 'Potential large expenses' },
  { value: 'longevity', label: 'Longer retirement' },
]
export const largeExpenseIdeas = [
  'Custom expense',
  'Vehicle replacement',
  'Major vehicle repair',
  'Roof replacement',
  'Heating / air conditioning',
  'Fence replacement',
  'Major appliances',
  'Plumbing / electrical work',
  'Exterior repairs',
  'Home accessibility modifications',
  'Moving / relocation',
  'Family support',
  'Pet emergency',
  'Insurance deductible',
  'Dental / vision / hearing costs',
]
export function newStress(
  plan: PlanDraft,
  id: string,
  kind: StressKind,
): StressDraft {
  return {
    id,
    kind,
    label: stressKinds.find((item) => item.value === kind)!.label,
    accountIds: plan.accounts
      .filter((account) => account.kind !== 'savings')
      .map((account) => account.id),
    startYear: '1',
    decline: '-20',
    recovery: '10',
    inflationPoints: '2',
    spendingPoints: '2',
    extraYears: '5',
    expenses: [],
  }
}

/** Build a separate input draft; never edit the shared plan or its strategies. */
export function stressPlan(base: PlanDraft, stress: StressDraft) {
  const parsed = evaluatePlan(base)
  if (!parsed.ok)
    return {
      ok: false as const,
      errors: parsed.errors.map((error) => `${error.path}: ${error.message}`),
    }
  const first = parsed.plan.phases[0]
  const horizonMonths = parsed.plan.phases.at(-1)?.endOffsetMonths
  if (!first || horizonMonths === undefined)
    throw new Error('A compiled plan must contain a complete phase timeline.')
  const errors: string[] = []
  if (!stress.label.trim()) errors.push('Enter a stress scenario name.')
  const plan = structuredClone(base)
  delete plan.stresses
  plan.finance ??= financeDraft(plan)
  const returnPath: ReturnPeriod[] = []
  const whole = (value: string, min: number, max: number, label: string) => {
    const number = Number(value)
    if (
      !/^\d+$/.test(value.trim()) ||
      !Number.isSafeInteger(number) ||
      number < min ||
      number > max
    ) {
      errors.push(`${label}: enter a whole number from ${min} to ${max}.`)
      return undefined
    }
    return number
  }
  if (stress.kind === 'downturn') {
    const year = whole(
      stress.startYear,
      1,
      100,
      'Downturn starting projection year',
    )
    const decline = parsePercentage(stress.decline)
    const recovery = parsePercentage(stress.recovery)
    if (!decline.ok || decline.value <= -1 || decline.value > 0)
      errors.push(
        'Downturn return must be greater than -100% and no more than 0%.',
      )
    if (!recovery.ok || recovery.value < 0)
      errors.push('Recovery return must be a finite percentage of at least 0%.')
    if (!stress.accountIds.length)
      errors.push('Select at least one account for the return stress.')
    if (new Set(stress.accountIds).size !== stress.accountIds.length)
      errors.push('Each affected account must be selected only once.')
    if (year !== undefined && decline.ok && recovery.ok) {
      const startMonth = (year - 1) * 12 + 1
      if (startMonth + 23 > horizonMonths)
        errors.push(
          'The downturn and recovery need two full projection years within the plan horizon.',
        )
      for (const accountId of stress.accountIds) {
        if (!plan.accounts.some((account) => account.id === accountId)) {
          errors.push(
            `The affected account ${accountId} no longer exists; review the selection.`,
          )
          continue
        }
        returnPath.push(
          {
            accountId,
            startMonth,
            endMonth: startMonth + 11,
            annualRate: decline.value,
          },
          {
            accountId,
            startMonth: startMonth + 12,
            endMonth: startMonth + 23,
            annualRate: recovery.value,
          },
        )
      }
    }
  } else if (stress.kind === 'inflation') {
    const inflation = parsePercentage(stress.inflationPoints)
    const spending = parsePercentage(stress.spendingPoints)
    const add = (value: string, extra: number, label: string) => {
      const amount = parsePercentage(value)
      if (!amount.ok) {
        errors.push(`${label}: ${amount.error}`)
        return value
      }
      return String((amount.value + extra) * 100)
    }
    if (!inflation.ok || inflation.value < 0)
      errors.push(
        'Inflation increase must be a finite, nonnegative number of percentage points.',
      )
    else
      plan.finance.inflation = add(
        plan.finance.inflation,
        inflation.value,
        'Base reporting inflation',
      )
    if (!spending.ok || spending.value < 0)
      errors.push(
        'Spending escalation increase must be a finite, nonnegative number of percentage points.',
      )
    else {
      plan.finance.spendingIncrease = add(
        plan.finance.spendingIncrease ?? '0',
        spending.value,
        'Base spending increase',
      )
      for (const phase of plan.phases)
        if (phase.cashFlow?.spendingIncrease != null)
          phase.cashFlow.spendingIncrease = add(
            phase.cashFlow.spendingIncrease,
            spending.value,
            `${phase.label} spending increase`,
          )
    }
  } else if (stress.kind === 'longevity') {
    const years = whole(stress.extraYears, 1, 100, 'Additional planning years')
    if (years !== undefined) {
      const months = horizonMonths + years * 12
      if (months > 1200)
        errors.push('The extended horizon must not exceed 100 years.')
      plan.duration = {
        years: String(Math.floor(months / 12)),
        months: String(months % 12),
      }
      plan.horizonMonths = String(months)
    }
  } else if (stress.kind === 'expense') {
    const selected = stress.expenses.filter((item) => item.enabled)
    if (!selected.length)
      errors.push('Add and include at least one potential expense.')
    for (const item of selected) {
      if (!item.label.trim())
        errors.push('Enter a name for each included expense.')
      const amount = parseMoney(item.amount)
      if (!amount.ok)
        errors.push(`${item.label || 'Expense'} amount: ${amount.error}`)
      const year = whole(item.year, 1, 100, `${item.label} projection year`)
      const month = whole(
        item.month,
        1,
        12,
        `${item.label} month within projection year`,
      )
      if (year === undefined || month === undefined) continue
      const offset = (year - 1) * 12 + month - 1
      if (offset >= horizonMonths)
        errors.push(
          `${item.label}: choose a month within the original plan horizon.`,
        )
      const age = first.primaryAgeMonths + offset
      let id = `stress-expense-${item.id}`
      while (plan.finance.expenses?.some((expense) => expense.id === id))
        id += '-copy'
      plan.finance.expenses ??= []
      plan.finance.expenses.push({
        ...newExpense(id),
        label: `Stress: ${item.label.trim()}`,
        amount: item.amount,
        years: String(Math.floor(age / 12)),
        months: String(age % 12),
      })
    }
  } else {
    errors.push('Choose a supported stress scenario type.')
  }
  return errors.length
    ? { ok: false as const, errors }
    : { ok: true as const, plan, returnPath }
}
