import { cents } from '../numeric'
import type { AccountMonthlyRow } from './projectionTypes'
import type { PlanTaxLedger } from './taxes'
import type { PlanAccount, PlanInput } from './types'
import { monthIndex } from './validation'

export type RmdAccountRule = {
  accountId: string
  startAge: number
  /** First calendar year only; already reflected in starting balances. */
  priorDistributionsCents: number
}
export type RmdAssumptions = {
  accounts: readonly RmdAccountRule[]
  factors: readonly { age: number; divisor: number }[]
}
export type RmdYearRow = {
  accountId: string
  calendarYear: number
  age: number
  divisor: number
  referenceBalanceCents: number
  requiredCents: number
  priorDistributionsCents: number
  qualifyingDistributionsCents: number
  additionalWithdrawalsCents: number
  remainingCents: number
  decemberIncluded: boolean
}

export const rmdSources = [
  {
    label: 'IRS Publication 590-B, Appendix B, Uniform Lifetime Table',
    url: 'https://www.irs.gov/publications/p590b',
  },
  {
    label: 'IRS required minimum distribution rules and timing',
    url: 'https://www.irs.gov/retirement-plans/plan-participant-employee/retirement-topics-required-minimum-distributions-rmds',
  },
  {
    label: 'IRS T.D. 10001: starting-age rules',
    url: 'https://www.irs.gov/irb/2024-33_IRB#TD-10001',
  },
]

/** IRS Uniform Lifetime Table, effective 2022; final age applies to 120 and over. */
export function uniformLifetimeFactors(): RmdAssumptions['factors'] {
  return [
    27.4, 26.5, 25.5, 24.6, 23.7, 22.9, 22, 21.1, 20.2, 19.4, 18.5, 17.7, 16.8,
    16, 15.2, 14.4, 13.7, 12.9, 12.2, 11.5, 10.8, 10.1, 9.5, 8.9, 8.4, 7.8, 7.3,
    6.8, 6.4, 6, 5.6, 5.2, 4.9, 4.6, 4.3, 4.1, 3.9, 3.7, 3.5, 3.4, 3.3, 3.1, 3,
    2.9, 2.8, 2.7, 2.5, 2.3, 2,
  ].map((divisor, index) => ({ age: 72 + index, divisor }))
}

export function isRmdAccount(account: Pick<PlanAccount, 'kind'>): boolean {
  return (
    account.kind === 'traditional-ira' || account.kind === 'traditional-401k'
  )
}

export function rmdAge(
  schedule: PlanInput,
  account: PlanAccount,
  year: number,
): number {
  const age =
    account.owner === 'primary'
      ? schedule.primaryAgeMonths
      : schedule.partnerAgeMonths
  if (account.owner === 'joint' || age === null)
    throw new Error('RMD accounts require a validated individual owner.')
  const decemberOffset = (year - 1) * 12 + 11 - monthIndex(schedule.startMonth)
  return Math.floor((age + decemberOffset) / 12)
}

export class RmdLedger {
  private readonly rows: RmdYearRow[] = []
  private readonly current = new Map<string, RmdYearRow>()
  private readonly forcedThisMonth = new Map<string, number>()
  private year: number | undefined
  private readonly assumptions: RmdAssumptions
  private readonly schedule: PlanInput

  constructor(assumptions: RmdAssumptions, schedule: PlanInput) {
    this.assumptions = assumptions
    this.schedule = schedule
  }

  beginMonth(
    year: number,
    accounts: readonly AccountMonthlyRow[],
    referenceBalances: ReadonlyMap<string, number | undefined>,
  ): void {
    this.forcedThisMonth.clear()
    if (year !== this.year) {
      this.year = year
      this.current.clear()
      for (const rule of this.assumptions.accounts) {
        const account = this.schedule.accounts.find(
          (item) => item.id === rule.accountId,
        )
        if (!account) throw new Error('Missing validated RMD account.')
        const age = rmdAge(this.schedule, account, year)
        if (age < rule.startAge) continue
        const factor = this.assumptions.factors.find(
          (item) => item.age === Math.min(age, 120),
        )
        const referenceBalanceCents = referenceBalances.get(account.id)
        if (!factor || referenceBalanceCents === undefined)
          throw new Error(
            'Missing validated RMD factor or prior year-end balance.',
          )
        const priorDistributionsCents =
          year === Number(this.schedule.startMonth.slice(0, 4))
            ? rule.priorDistributionsCents
            : 0
        const requiredCents = cents(referenceBalanceCents / factor.divisor)
        const row: RmdYearRow = {
          accountId: account.id,
          calendarYear: year,
          age,
          divisor: factor.divisor,
          referenceBalanceCents,
          requiredCents,
          priorDistributionsCents,
          qualifyingDistributionsCents: 0,
          additionalWithdrawalsCents: 0,
          remainingCents: Math.max(0, requiredCents - priorDistributionsCents),
          decemberIncluded: false,
        }
        this.current.set(account.id, row)
        this.rows.push(row)
      }
    }
    for (const account of accounts)
      this.credit(account.accountId, account.scheduledWithdrawalsCents)
  }

  credit(accountId: string, amount: number): void {
    const row = this.current.get(accountId)
    if (!row) return
    row.qualifyingDistributionsCents = cents(
      row.qualifyingDistributionsCents + amount,
    )
    row.remainingCents = Math.max(0, row.remainingCents - amount)
  }

  takeRemaining(account: AccountMonthlyRow, taxes?: PlanTaxLedger): number {
    const row = this.current.get(account.accountId)
    if (!row) return 0
    const amount = Math.min(row.remainingCents, account.closingBalanceCents)
    taxes?.withdraw(
      account.accountId,
      amount,
      account.closingBalanceCents,
      undefined,
      'Required minimum distribution',
    )
    account.closingBalanceCents -= amount
    account.automaticWithdrawalsCents = cents(
      account.automaticWithdrawalsCents + amount,
    )
    row.additionalWithdrawalsCents = cents(
      row.additionalWithdrawalsCents + amount,
    )
    this.forcedThisMonth.set(
      account.accountId,
      cents((this.forcedThisMonth.get(account.accountId) ?? 0) + amount),
    )
    this.credit(account.accountId, amount)
    return amount
  }

  endMonth(
    accounts: readonly AccountMonthlyRow[],
    calendarMonth: number,
  ): void {
    for (const account of accounts) {
      this.credit(
        account.accountId,
        account.automaticWithdrawalsCents -
          (this.forcedThisMonth.get(account.accountId) ?? 0),
      )
      const row = this.current.get(account.accountId)
      if (row && calendarMonth === 12) row.decemberIncluded = true
    }
  }

  result(): RmdYearRow[] {
    // Bound report totals as well as each individual requirement.
    for (const key of [
      'requiredCents',
      'qualifyingDistributionsCents',
      'additionalWithdrawalsCents',
      'remainingCents',
    ] as const)
      this.rows.reduce((total, row) => cents(total + row[key]), 0)
    return this.rows
  }
}
