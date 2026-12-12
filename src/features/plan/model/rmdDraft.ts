import { uniformLifetimeFactors, type PlanIssue } from '../../../domain/plan'
import { parseMoney } from '../../../shared/numbers'
import type { PlanDraft } from './draft'

export type RmdAccountDraft = { startAge: string; priorDistributions: string }
export type RmdDraft = {
  enabled: boolean
  accounts: Record<string, RmdAccountDraft>
  factors: { age: string; divisor: string }[]
}

export function newRmdDraft(): RmdDraft {
  return {
    enabled: false,
    accounts: {},
    factors: uniformLifetimeFactors().map((row) => ({
      age: String(row.age),
      divisor: String(row.divisor),
    })),
  }
}

export function rmdAccountDraft(
  plan: PlanDraft,
  accountId: string,
): RmdAccountDraft {
  return (
    plan.rmd?.accounts[accountId] ?? { startAge: '', priorDistributions: '0' }
  )
}

export function rmdAccounts(plan: PlanDraft) {
  return plan.accounts.filter(
    (account) =>
      account.kind === 'traditional-ira' || account.kind === 'traditional-401k',
  )
}

export function parseRmdDraft(plan: PlanDraft, errors: PlanIssue[]) {
  const config = plan.rmd
  if (!config?.enabled) return undefined
  const number = (value: string, path: string, whole: boolean) => {
    if (
      !(whole ? /^\d+$/ : /^\d+(?:\.\d+)?$/).test(value.trim()) ||
      !Number.isFinite(Number(value))
    ) {
      errors.push({
        path,
        message: whole
          ? 'Enter a whole age in years.'
          : 'Enter a positive distribution divisor, such as 26.5.',
      })
      return undefined
    }
    return Number(value)
  }
  return {
    accounts: rmdAccounts(plan).map((account, index) => {
      const settings = rmdAccountDraft(plan, account.id)
      const path = `rmd.accounts.${index}`
      const prior = parseMoney(settings.priorDistributions)
      if (!prior.ok)
        errors.push({
          path: `${path}.priorDistributionsCents`,
          message: prior.error,
        })
      return {
        accountId: account.id,
        startAge: number(settings.startAge, `${path}.startAge`, true),
        priorDistributionsCents: prior.ok ? prior.value : undefined,
      }
    }),
    factors: config.factors.map((row, index) => ({
      age: number(row.age, `rmd.factors.${index}.age`, true),
      divisor: number(row.divisor, `rmd.factors.${index}.divisor`, false),
    })),
  }
}
