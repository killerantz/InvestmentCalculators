import type { PlanIssue } from '../../../domain/plan'
import type { PlanDraft } from './draft'
import { editorField, type EditorField } from './editorFields'
import { financeDraft, type ExpenseDraft } from './financeDraft'
import { parseMoney, parsePercentage } from '../../../shared/numbers'

export function parseExpenseDrafts(plan: PlanDraft, errors: PlanIssue[]) {
  return (plan.finance?.expenses ?? []).map((expense, index) => {
    const path = `expenses.${index}`
    function age(yearsText: string, monthsText: string, key: string) {
      const years = Number(yearsText)
      const months = Number(monthsText)
      if (
        !/^\d+$/.test(yearsText.trim()) ||
        !/^\d+$/.test(monthsText.trim()) ||
        !Number.isSafeInteger(years * 12 + months) ||
        months > 11
      )
        errors.push({
          path: `${path}.${key}`,
          message: 'Enter whole age years and additional months from 0 to 11.',
        })
      return years * 12 + months
    }
    const amount = parseMoney(expense.amount)
    if (!amount.ok)
      errors.push({ path: `${path}.amountCents`, message: amount.error })
    const recurring = expense.frequency !== 'once'
    const increase = parsePercentage(recurring ? expense.increase : '0')
    if (!increase.ok)
      errors.push({
        path: `${path}.annualIncreaseRate`,
        message: increase.error,
      })
    return {
      id: expense.id,
      label: expense.label.trim(),
      person: expense.person,
      frequency: expense.frequency,
      startAgeMonths: age(expense.years, expense.months, 'startAgeMonths'),
      endAgeMonths:
        recurring && expense.endEnabled
          ? age(expense.endYears, expense.endMonths, 'endAgeMonths')
          : null,
      amountCents: amount.ok ? amount.value : undefined,
      annualIncreaseRate: increase.ok ? increase.value : undefined,
    }
  })
}

export function expenseEditor(
  plan: PlanDraft,
  update: (edit: (draft: PlanDraft) => void) => void,
  errors: readonly PlanIssue[],
  remove: (expense: ExpenseDraft) => void,
) {
  return (plan.finance?.expenses ?? []).map((expense, index) => {
    const path = `expenses.${index}`
    const edit = (change: (expense: ExpenseDraft) => void) =>
      update((draft) => {
        draft.finance ??= financeDraft(draft)
        const current = draft.finance.expenses?.find(
          (item) => item.id === expense.id,
        )
        if (!current) throw new Error('Cannot edit a missing expense.')
        change(current)
      })
    function field(
      key: string,
      label: string,
      value: string,
      change: (value: string) => void,
      help: string,
      options?: { value: string; label: string }[],
      numeric = true,
    ): EditorField {
      const error = errors
        .filter((issue) => issue.path === `${path}.${key}`)
        .map((issue) => issue.message)
        .join(' ')
      return {
        ...editorField(
          `${path}.${key}-${label}`,
          label,
          value,
          change,
          options,
          numeric,
        ),
        help,
        ...(error ? { error } : {}),
      }
    }
    const recurring = expense.frequency !== 'once'
    return {
      id: expense.id,
      label: expense.label || `Expense ${index + 1}`,
      error: errors
        .filter((issue) => issue.path === path)
        .map((issue) => issue.message)
        .join(' '),
      remove: () => remove(expense),
      recurring,
      endEnabled: expense.endEnabled,
      toggleEnd: (enabled: boolean) =>
        edit((item) => {
          item.endEnabled = enabled
        }),
      fields: [
        field(
          'label',
          'Expense name',
          expense.label,
          (value) =>
            edit((item) => {
              item.label = value
            }),
          'Use a distinct name, such as Health insurance, Travel, or Roof replacement.',
          undefined,
          false,
        ),
        field(
          'frequency',
          'Expense frequency',
          expense.frequency,
          (value) =>
            edit((item) => {
              item.frequency = value
            }),
          'One-time occurs only at the start age. Monthly repeats every month. Annual repeats in the start-age month each year.',
          [
            { value: 'once', label: 'One-time' },
            { value: 'monthly', label: 'Monthly' },
            { value: 'annual', label: 'Annual' },
          ],
        ),
        field(
          'person',
          'Age anchor',
          expense.person,
          (value) =>
            edit((item) => {
              item.person = value
            }),
          'Timing follows this person on the household timeline. This does not imply eligibility or which account pays.',
          [
            { value: 'primary', label: 'Primary person' },
            { value: 'partner', label: 'Partner' },
          ],
        ),
        field(
          'startAgeMonths',
          'Expense start age: years',
          expense.years,
          (value) =>
            edit((item) => {
              item.years = value
            }),
          'Enter the age when this cost first occurs. Recurring costs already started before the plan retain their anniversary increases. Past one-time costs are not repeated.',
        ),
        field(
          'startAgeMonths',
          'Expense start age: additional months (0-11)',
          expense.months,
          (value) =>
            edit((item) => {
              item.months = value
            }),
          'Use years plus additional months for monthly precision.',
        ),
        field(
          'amountCents',
          recurring
            ? 'Amount per payment at start age ($)'
            : 'One-time amount at start age ($)',
          expense.amount,
          (value) =>
            edit((item) => {
              item.amount = value
            }),
          'Dollars when the expense first starts, not today. Added to baseline spending; do not include the same cost in both. Annual amounts are charged once, not divided across months.',
        ),
        ...(recurring
          ? [
              field(
                'annualIncreaseRate',
                'Annual expense increase (%)',
                expense.increase,
                (value) =>
                  edit((item) => {
                    item.increase = value
                  }),
                "Applied on this expense's start anniversaries, first after 12 months. Independent of baseline spending increases and reporting inflation. Use 0 for fixed payments.",
              ),
            ]
          : []),
      ],
      endFields: [
        field(
          'endAgeMonths',
          'Stop before age: years',
          expense.endYears,
          (value) =>
            edit((item) => {
              item.endYears = value
            }),
          'Exclusive end age: no expense is charged in this month or later. Leave the stop-age option off to continue through the plan.',
        ),
        field(
          'endAgeMonths',
          'Stop before age: additional months (0-11)',
          expense.endMonths,
          (value) =>
            edit((item) => {
              item.endMonths = value
            }),
          'Uses the same person as the expense start. End age must be later than start age.',
        ),
      ],
    }
  })
}
