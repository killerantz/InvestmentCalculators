import { isRmdAccount, rmdAge, type RmdAssumptions } from './rmd'
import type { PlanInput, PlanIssue } from './types'
import { collection, integer, money, object, text } from './validation'

export function parseRmd(
  value: unknown,
  schedule: PlanInput | undefined,
  errors: PlanIssue[],
): RmdAssumptions | undefined {
  const fields = object(value, 'rmd', ['accounts', 'factors'], errors)
  if (!fields) return undefined
  const accounts = collection(
    fields.accounts,
    'rmd.accounts',
    false,
    (value, path, issues) => {
      const fields = object(
        value,
        path,
        ['accountId', 'startAge', 'priorDistributionsCents'],
        issues,
      )
      if (!fields) return undefined
      const accountId = text(fields.accountId, `${path}.accountId`, issues)
      const startAge = integer(
        fields.startAge,
        `${path}.startAge`,
        72,
        120,
        'Enter a whole starting age from 72 to 120.',
        issues,
      )
      const priorDistributionsCents = money(
        fields.priorDistributionsCents,
        `${path}.priorDistributionsCents`,
        issues,
      )
      if (
        accountId === undefined ||
        startAge === undefined ||
        priorDistributionsCents === undefined
      )
        return undefined
      return { accountId, startAge, priorDistributionsCents }
    },
    errors,
  )
  const factors = collection(
    fields.factors,
    'rmd.factors',
    true,
    (value, path, issues) => {
      const fields = object(value, path, ['age', 'divisor'], issues)
      if (!fields) return undefined
      const age = integer(
        fields.age,
        `${path}.age`,
        72,
        120,
        'Enter a whole age from 72 to 120.',
        issues,
      )
      const divisor = fields.divisor
      if (
        typeof divisor !== 'number' ||
        !Number.isFinite(divisor) ||
        divisor < 1
      ) {
        issues.push({
          path: `${path}.divisor`,
          message: 'Enter a finite distribution divisor of at least 1.',
        })
        return undefined
      }
      if (age === undefined) return undefined
      return { age, divisor }
    },
    errors,
  )
  if (!accounts || !factors) return undefined
  if (new Set(factors.map((item) => item.age)).size !== factors.length)
    errors.push({
      path: 'rmd.factors',
      message: 'Each factor age must be unique.',
    })
  if (new Set(accounts.map((item) => item.accountId)).size !== accounts.length)
    errors.push({
      path: 'rmd.accounts',
      message: 'Each RMD account must be unique.',
    })
  if (schedule) {
    for (const account of schedule.accounts.filter(isRmdAccount))
      if (!accounts.some((rule) => rule.accountId === account.id))
        errors.push({
          path: 'rmd.accounts',
          message: `Enter RMD assumptions for ${account.label}.`,
        })
    const firstYear = Number(schedule.startMonth.slice(0, 4))
    const lastYear =
      firstYear +
      Math.floor(
        (Number(schedule.startMonth.slice(5)) -
          1 +
          schedule.horizonMonths -
          1) /
          12,
      )
    accounts.forEach((rule, index) => {
      const path = `rmd.accounts.${index}`
      const account = schedule.accounts.find(
        (account) => account.id === rule.accountId,
      )
      if (
        !account ||
        !isRmdAccount(account) ||
        account.owner === 'joint' ||
        (account.owner === 'partner' && schedule.partnerAgeMonths === null)
      ) {
        errors.push({
          path: `${path}.accountId`,
          message:
            'Choose an individually owned traditional IRA or 401k with an available owner age.',
        })
        return
      }
      if (
        rmdAge(schedule, account, firstYear) >= rule.startAge &&
        account.priorYearEndBalanceCents === undefined
      )
        errors.push({
          path: `${path}.priorYearEndBalanceCents`,
          message: `Enter ${account.label}'s prior December 31 balance for the first-year RMD. It is not inferred from the starting balance.`,
        })
      if (
        schedule.startMonth.endsWith('-01') &&
        rule.priorDistributionsCents !== 0
      )
        errors.push({
          path: `${path}.priorDistributionsCents`,
          message:
            'A January start has no earlier months in the same year; enter 0.',
        })
      for (let year = firstYear; year <= lastYear; year++) {
        const age = rmdAge(schedule, account, year)
        if (
          age >= rule.startAge &&
          !factors.some((item) => item.age === Math.min(age, 120))
        ) {
          errors.push({
            path: 'rmd.factors',
            message: `Provide the distribution factor for age ${Math.min(age, 120)} (${account.label}, ${year}).`,
          })
          break
        }
      }
    })
  }
  return { accounts, factors }
}
