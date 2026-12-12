import type { PlanInput, PlanIssue } from './types'
import { collection, integer, object, text } from './validation'

export type ReturnPeriod = {
  accountId: string
  /** One-based projection months, inclusive. */
  startMonth: number
  endMonth: number
  /** Effective annual total return, accrued through equivalent monthly rates. */
  annualRate: number
}

export function parseReturnPath(
  value: unknown,
  schedule: PlanInput | undefined,
  errors: PlanIssue[],
): ReturnPeriod[] | undefined {
  const result = collection(
    value,
    'returnPath',
    false,
    (value, path, issues) => {
      const fields = object(
        value,
        path,
        ['accountId', 'startMonth', 'endMonth', 'annualRate'],
        issues,
      )
      if (!fields) return undefined
      const accountId = text(fields.accountId, `${path}.accountId`, issues)
      const startMonth = integer(
        fields.startMonth,
        `${path}.startMonth`,
        1,
        schedule?.horizonMonths ?? 1200,
        'Choose a whole projection month within the horizon.',
        issues,
      )
      const endMonth = integer(
        fields.endMonth,
        `${path}.endMonth`,
        1,
        schedule?.horizonMonths ?? 1200,
        'Choose a whole projection month within the horizon.',
        issues,
      )
      const annualRate = fields.annualRate
      if (
        typeof annualRate !== 'number' ||
        !Number.isFinite(annualRate) ||
        annualRate <= -1
      ) {
        issues.push({
          path: `${path}.annualRate`,
          message: 'Enter a finite effective annual return greater than -100%.',
        })
        return undefined
      }
      if (
        accountId === undefined ||
        startMonth === undefined ||
        endMonth === undefined
      )
        return undefined
      if (endMonth < startMonth)
        issues.push({
          path: `${path}.endMonth`,
          message: 'The ending month must not precede the starting month.',
        })
      if (
        schedule &&
        !schedule.accounts.some((account) => account.id === accountId)
      )
        issues.push({
          path: `${path}.accountId`,
          message: 'The return-path account does not exist.',
        })
      return { accountId, startMonth, endMonth, annualRate }
    },
    errors,
  )
  result?.forEach((period, index) => {
    if (
      result
        .slice(0, index)
        .some(
          (other) =>
            other.accountId === period.accountId &&
            other.startMonth <= period.endMonth &&
            period.startMonth <= other.endMonth,
        )
    )
      errors.push({
        path: `returnPath.${index}`,
        message: 'Return periods for the same account must not overlap.',
      })
  })
  return result
}
