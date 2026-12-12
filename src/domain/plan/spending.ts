import { cents } from '../numeric'
import type { PlannedExpense } from './projectionTypes'
import type { PlanIssue } from './types'
import { integer, money, object, text } from './validation'

export function increaseRate(
  value: unknown,
  path: string,
  errors: PlanIssue[],
) {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) {
    errors.push({
      path,
      message: 'Enter a finite annual increase rate of at least 0.',
    })
    return undefined
  }
  return value
}

export function anniversaryAmount(
  amount: number,
  rate: number,
  elapsedMonths: number,
): number {
  if (elapsedMonths < 0 || amount === 0) return 0
  return cents(
    amount * Math.exp(Math.log1p(rate) * Math.floor(elapsedMonths / 12)),
  )
}

export function expensePayment(
  expense: PlannedExpense,
  ageMonths: number,
): number {
  const elapsed = ageMonths - expense.startAgeMonths
  if (
    elapsed < 0 ||
    (expense.endAgeMonths !== null && ageMonths >= expense.endAgeMonths)
  )
    return 0
  if (expense.frequency === 'once')
    return elapsed === 0 ? expense.amountCents : 0
  if (expense.frequency === 'annual' && elapsed % 12 !== 0) return 0
  return anniversaryAmount(
    expense.amountCents,
    expense.annualIncreaseRate,
    elapsed,
  )
}

export function parseExpense(
  value: unknown,
  path: string,
  errors: PlanIssue[],
): PlannedExpense | undefined {
  const fields = object(
    value,
    path,
    [
      'id',
      'label',
      'person',
      'startAgeMonths',
      'endAgeMonths',
      'frequency',
      'amountCents',
      'annualIncreaseRate',
    ],
    errors,
  )
  if (!fields) return undefined
  const id = text(fields.id, `${path}.id`, errors)
  const label = text(fields.label, `${path}.label`, errors)
  const person = fields.person
  if (person !== 'primary' && person !== 'partner')
    errors.push({
      path: `${path}.person`,
      message: 'Choose primary or partner.',
    })
  const age = (value: unknown, key: string) =>
    integer(
      value,
      `${path}.${key}`,
      0,
      1800,
      'Enter whole age months from 0 to 1800.',
      errors,
    )
  const startAgeMonths = age(fields.startAgeMonths, 'startAgeMonths')
  const endAgeMonths =
    fields.endAgeMonths === null
      ? null
      : age(fields.endAgeMonths, 'endAgeMonths')
  const frequency = fields.frequency
  if (frequency !== 'once' && frequency !== 'monthly' && frequency !== 'annual')
    errors.push({
      path: `${path}.frequency`,
      message: 'Choose once, monthly, or annual.',
    })
  const amountCents = money(fields.amountCents, `${path}.amountCents`, errors)
  const annualIncreaseRate = increaseRate(
    fields.annualIncreaseRate,
    `${path}.annualIncreaseRate`,
    errors,
  )
  if (
    startAgeMonths !== undefined &&
    endAgeMonths != null &&
    endAgeMonths <= startAgeMonths
  )
    errors.push({
      path: `${path}.endAgeMonths`,
      message: 'The exclusive end age must be after the start age.',
    })
  if (
    frequency === 'once' &&
    (endAgeMonths !== null || annualIncreaseRate !== 0)
  )
    errors.push({
      path,
      message:
        'A one-time expense requires no end age and a zero increase rate.',
    })
  if (
    id === undefined ||
    label === undefined ||
    (person !== 'primary' && person !== 'partner') ||
    startAgeMonths === undefined ||
    endAgeMonths === undefined ||
    (frequency !== 'once' &&
      frequency !== 'monthly' &&
      frequency !== 'annual') ||
    amountCents === undefined ||
    annualIncreaseRate === undefined
  )
    return undefined
  return {
    id,
    label,
    person,
    startAgeMonths,
    endAgeMonths,
    frequency,
    amountCents,
    annualIncreaseRate,
  }
}
