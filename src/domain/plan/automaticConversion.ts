import { cents } from '../numeric'
import type { PlanBracketAssumptions } from './bracketTypes'
import type { AccountMonthlyRow } from './projectionTypes'
import type { PlanTaxLedger } from './taxes'
import type { PlanInput, PlanIssue } from './types'
import { integer, object, text } from './validation'

export type AutomaticConversion = {
  sourceAccountId: string
  destinationAccountId: string
  startYear: number
  endYear: number
  /** Highest finite ordinary bracket rate allowed, using each year's effective rules. */
  maximumRate: number
}

export type AutomaticConversionRow = {
  calendarYear: number
  amountCents: number
  ceilingCents: number
  ordinaryTaxableCents: number
  reason: 'converted' | 'no-room' | 'funding-shortfall' | 'source-empty'
}

export function conversionCeiling(
  brackets: PlanBracketAssumptions,
  year: number,
  maximumRate: number,
): number | undefined {
  const rule = brackets.rules
    .filter((rule) => rule.effectiveYear <= year)
    .sort((a, b) => b.effectiveYear - a.effectiveYear)[0]
  // Stop at the first disallowed band rather than jumping over it.
  let ceiling: number | undefined
  for (const band of rule?.ordinaryBrackets ?? []) {
    if (band.rate > maximumRate || band.upToCents === null) break
    ceiling = band.upToCents
  }
  return ceiling
}

export function parseAutomaticConversion(
  value: unknown,
  schedule: PlanInput | undefined,
  brackets: PlanBracketAssumptions | undefined,
  errors: PlanIssue[],
): AutomaticConversion | undefined {
  const path = 'automaticConversion'
  const fields = object(
    value,
    path,
    [
      'sourceAccountId',
      'destinationAccountId',
      'startYear',
      'endYear',
      'maximumRate',
    ],
    errors,
  )
  if (!fields) return undefined
  const sourceAccountId = text(
    fields.sourceAccountId,
    `${path}.sourceAccountId`,
    errors,
  )
  const destinationAccountId = text(
    fields.destinationAccountId,
    `${path}.destinationAccountId`,
    errors,
  )
  const startYear = integer(
    fields.startYear,
    `${path}.startYear`,
    1,
    9999,
    'Enter a calendar year from 1 to 9999.',
    errors,
  )
  const endYear = integer(
    fields.endYear,
    `${path}.endYear`,
    1,
    9999,
    'Enter a calendar year from 1 to 9999.',
    errors,
  )
  const maximumRate = fields.maximumRate
  if (
    typeof maximumRate !== 'number' ||
    !Number.isFinite(maximumRate) ||
    maximumRate < 0 ||
    maximumRate >= 1
  )
    errors.push({
      path: `${path}.maximumRate`,
      message: 'Enter a bracket rate from 0% to less than 100%.',
    })
  if (!brackets)
    errors.push({
      path,
      message: 'Enable federal bracket estimates for automatic conversions.',
    })
  if (schedule) {
    const source = schedule.accounts.find(
      (account) => account.id === sourceAccountId,
    )
    const destination = schedule.accounts.find(
      (account) => account.id === destinationAccountId,
    )
    if (
      !source ||
      !['traditional-ira', 'traditional-401k'].includes(source.kind)
    )
      errors.push({
        path: `${path}.sourceAccountId`,
        message: 'Choose a traditional IRA or 401k source.',
      })
    if (
      !destination ||
      !['roth-ira', 'roth-401k'].includes(destination.kind) ||
      destination.owner === 'joint' ||
      destination.owner !== source?.owner
    )
      errors.push({
        path: `${path}.destinationAccountId`,
        message: 'Choose a Roth account owned by the same individual.',
      })
  }
  if (
    sourceAccountId === undefined ||
    destinationAccountId === undefined ||
    startYear === undefined ||
    endYear === undefined ||
    typeof maximumRate !== 'number'
  )
    return undefined
  if (endYear < startYear)
    errors.push({
      path: `${path}.endYear`,
      message: 'The last conversion year must not precede the first.',
    })
  if (brackets && schedule) {
    const first = Number(schedule.startMonth.slice(0, 4))
    const last =
      first +
      Math.floor(
        (Number(schedule.startMonth.slice(5)) + schedule.horizonMonths - 13) /
          12,
      )
    for (
      let year = Math.max(first, startYear);
      year <= Math.min(last, endYear);
      year++
    )
      if (conversionCeiling(brackets, year, maximumRate) === undefined) {
        errors.push({
          path: `${path}.maximumRate`,
          message: `No finite ordinary bracket at or below this rate applies in ${year}. Review the effective tax rules.`,
        })
        break
      }
  }
  return {
    sourceAccountId,
    destinationAccountId,
    startYear,
    endYear,
    maximumRate,
  }
}

function convert(
  ledger: PlanTaxLedger,
  accounts: ReadonlyMap<string, AccountMonthlyRow>,
  config: AutomaticConversion,
  amount: number,
) {
  const source = accounts.get(config.sourceAccountId)
  const destination = accounts.get(config.destinationAccountId)
  if (!source || !destination)
    throw new Error('Missing validated conversion account.')
  ledger.withdraw(
    source.accountId,
    amount,
    source.closingBalanceCents,
    destination.accountId,
    'December bracket-fill conversion',
  )
  ledger.deposit(destination.accountId, amount)
  source.closingBalanceCents -= amount
  destination.closingBalanceCents = cents(
    destination.closingBalanceCents + amount,
  )
  source.transfersOutCents = cents(source.transfersOutCents + amount)
  source.rothConversionsOutCents = cents(
    source.rothConversionsOutCents + amount,
  )
  destination.transfersInCents = cents(destination.transfersInCents + amount)
  destination.rothConversionsInCents = cents(
    destination.rothConversionsInCents + amount,
  )
}

/** December spending is already funded. Trials add only a conversion and its tax funding. */
export function fillConversionBracket(
  ledger: PlanTaxLedger,
  accounts: ReadonlyMap<string, AccountMonthlyRow>,
  config: AutomaticConversion,
  calendarYear: number,
  ceilingCents: number,
  surplus: number,
  order: readonly string[],
  spendingShortfall: boolean,
): { surplus: number; row: AutomaticConversionRow } {
  const source = accounts.get(config.sourceAccountId)
  if (!source) throw new Error('Missing validated conversion source.')
  const status = ledger.conversionStatus()
  let reason: AutomaticConversionRow['reason'] = 'converted'
  let amount = 0
  if (spendingShortfall || status.unpaidTaxCents > 0)
    reason = 'funding-shortfall'
  else if (status.ordinaryTaxableCents >= ceilingCents) reason = 'no-room'
  else if (source.closingBalanceCents === 0) reason = 'source-empty'
  else {
    const feasible = (candidate: number) => {
      const trial = ledger.fork()
      const balances = new Map(
        [...accounts].map(([id, row]) => [id, { ...row }]),
      )
      convert(trial, balances, config, candidate)
      trial.fund(surplus, 0, order, balances)
      const after = trial.conversionStatus()
      return (
        after.unpaidTaxCents === 0 && after.ordinaryTaxableCents <= ceilingCents
      )
    }
    let high = source.closingBalanceCents
    // Tax funding can only add ordinary income after the already-funded spending.
    while (amount < high) {
      const mid = amount + Math.ceil((high - amount) / 2)
      if (feasible(mid)) amount = mid
      else high = mid - 1
    }
    if (amount === 0) reason = 'funding-shortfall'
    else {
      convert(ledger, accounts, config, amount)
      surplus = ledger.fund(surplus, 0, order, accounts).surplus
    }
  }
  return {
    surplus,
    row: {
      calendarYear,
      amountCents: amount,
      ceilingCents,
      ordinaryTaxableCents: ledger.conversionStatus().ordinaryTaxableCents,
      reason,
    },
  }
}
