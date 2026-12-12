import { cents } from '../numeric'
import type {
  BracketCalendarYear,
  BracketSlice,
  BracketSnapshot,
  BracketTaxEvent,
  BracketTaxProjection,
  PlanBracketAssumptions,
  TaxBracket,
  TaxRuleSet,
} from './bracketTypes'
import type { PlanInput } from './types'

const scale = 10000n
const taxScale = scale * scale
const positive = (value: bigint) => (value > 0n ? value : 0n)
const minimum = (a: bigint, b: bigint) => (a < b ? a : b)
const units = (value: number) => BigInt(value) * scale
const rateUnits = (rate: number) => BigInt(Math.round(rate * 10000))

function rounded(value: bigint, divisor = scale): number {
  const sign = value < 0n ? -1n : 1n
  const magnitude = value * sign
  return cents(Number(sign * ((magnitude + divisor / 2n) / divisor)))
}

function slices(
  amount: bigint,
  offset: bigint,
  brackets: readonly TaxBracket[],
) {
  let lower = 0n
  let tax = 0n
  const rows = brackets.map((bracket) => {
    const upper =
      bracket.upToCents === null ? offset + amount : units(bracket.upToCents)
    const start = lower > offset ? lower : offset
    const occupied = positive(minimum(offset + amount, upper) - start)
    tax += occupied * rateUnits(bracket.rate)
    lower = upper
    return { ...bracket, amountCents: rounded(occupied) }
  })
  return { rows, tax }
}

/**
 * Fractional-cent deductions and bracket taxes stay exact until the total is
 * rounded once. This keeps incremental tax/net proceeds monotone for gross-up.
 */
export function calculateBracketTax(
  assumptions: PlanBracketAssumptions,
  rule: TaxRuleSet,
  year: number,
  eligibleSeniors: number,
  ordinaryIncomeCents: number,
  preferentialIncomeCents: number,
): BracketSnapshot {
  const income = cents(ordinaryIncomeCents + preferentialIncomeCents)
  const magiCents = cents(income + rule.magiAdjustmentCents)
  const age65DeductionCents = cents(eligibleSeniors * rule.age65DeductionCents)
  const senior = assumptions.seniorDeduction
  const seniorActive =
    year >= senior.startYear &&
    year <= senior.endYear &&
    rule.filingStatus !== 'married-separate'
  const threshold =
    rule.filingStatus === 'married-joint'
      ? senior.jointPhaseoutCents
      : senior.singlePhaseoutCents
  const seniorAmount = seniorActive
    ? BigInt(eligibleSeniors) *
      positive(
        units(senior.amountPerPersonCents) -
          BigInt(Math.max(0, magiCents - threshold)) *
            rateUnits(senior.phaseoutRate),
      )
    : 0n
  let manualDeductionCents = 0
  for (const deduction of assumptions.deductions)
    if (year >= deduction.startYear && year <= deduction.endYear)
      manualDeductionCents = cents(manualDeductionCents + deduction.amountCents)
  const fixedDeduction = cents(
    cents(rule.standardDeductionCents + age65DeductionCents) +
      manualDeductionCents,
  )
  const deduction = units(fixedDeduction) + seniorAmount
  rounded(deduction)
  const ordinary = positive(units(ordinaryIncomeCents) - deduction)
  const totalTaxable = positive(units(income) - deduction)
  const preferred = totalTaxable - ordinary
  const ordinaryBands = slices(ordinary, 0n, rule.ordinaryBrackets)
  const preferredBands = slices(preferred, ordinary, rule.preferentialBrackets)
  const regularTax = slices(totalTaxable, 0n, rule.ordinaryBrackets).tax
  const totalTax = minimum(ordinaryBands.tax + preferredBands.tax, regularTax)
  const totalTaxCents = rounded(totalTax, taxScale)
  const ordinaryTaxCents = rounded(ordinaryBands.tax, taxScale)
  const currentBracket = rule.ordinaryBrackets.find(
    (bracket) =>
      bracket.upToCents === null || units(bracket.upToCents) > ordinary,
  )
  if (!currentBracket)
    throw new Error('Validated brackets must end with an unlimited band.')
  return {
    ordinaryIncomeCents,
    preferentialIncomeCents,
    magiCents,
    standardDeductionCents: rule.standardDeductionCents,
    age65DeductionCents,
    seniorDeductionCents: rounded(seniorAmount),
    manualDeductionCents,
    ordinaryTaxableCents: rounded(ordinary),
    preferentialTaxableCents: rounded(preferred),
    ordinaryTaxCents,
    preferentialTaxCents: totalTaxCents - ordinaryTaxCents,
    totalTaxCents,
    ordinarySlices: ordinaryBands.rows,
    preferentialSlices: preferredBands.rows,
    ordinaryRoomCents:
      currentBracket.upToCents === null
        ? null
        : rounded(units(currentBracket.upToCents) - ordinary),
    nextOrdinaryRate: currentBracket.rate,
  }
}

function differences(
  after: readonly BracketSlice[],
  before: readonly BracketSlice[],
) {
  return after.map((slice, index) => {
    const prior = before[index]
    if (!prior)
      throw new Error('Bracket shapes must remain fixed within a tax year.')
    return { ...slice, amountCents: slice.amountCents - prior.amountCents }
  })
}

export class BracketTaxLedger {
  private readonly years: BracketCalendarYear[] = []
  private readonly events: BracketTaxEvent[] = []
  private rule: TaxRuleSet | undefined
  private current: BracketCalendarYear | undefined
  private calendarMonth = ''
  private seniors = 0
  private readonly assumptions: PlanBracketAssumptions
  private readonly schedule: PlanInput

  constructor(assumptions: PlanBracketAssumptions, schedule: PlanInput) {
    this.assumptions = assumptions
    this.schedule = schedule
  }

  /** Isolated current-year state for a funding trial; never copies reporting history. */
  fork(): BracketTaxLedger {
    const trial = new BracketTaxLedger(this.assumptions, this.schedule)
    trial.rule = this.rule
    trial.current = this.current ? structuredClone(this.current) : undefined
    trial.calendarMonth = this.calendarMonth
    trial.seniors = this.seniors
    return trial
  }

  ordinaryTaxableCents(): number {
    if (!this.current) throw new Error('Missing current tax year.')
    return this.current.snapshot.ordinaryTaxableCents
  }

  beginMonth(calendarMonth: string, offset: number): void {
    this.calendarMonth = calendarMonth
    const year = Number(calendarMonth.slice(0, 4))
    if (this.current?.calendarYear === year) {
      this.current.monthsModeled++
      return
    }
    this.rule = this.assumptions.rules
      .filter((rule) => rule.effectiveYear <= year)
      .sort((a, b) => b.effectiveYear - a.effectiveYear)[0]
    if (!this.rule)
      throw new Error('No validated bracket rule for the calendar year.')
    const decemberOffset = offset + 12 - Number(calendarMonth.slice(5, 7))
    const primary =
      this.schedule.primaryAgeMonths + decemberOffset >= 65 * 12 ? 1 : 0
    const partner =
      this.rule.filingStatus === 'married-joint' &&
      this.schedule.partnerAgeMonths !== null &&
      this.schedule.partnerAgeMonths + decemberOffset >= 65 * 12
        ? 1
        : 0
    this.seniors = primary + partner
    const snapshot = calculateBracketTax(
      this.assumptions,
      this.rule,
      year,
      this.seniors,
      this.rule.otherOrdinaryIncomeCents,
      this.rule.otherPreferentialIncomeCents,
    )
    this.current = {
      calendarYear: year,
      ruleId: this.rule.id,
      ruleLabel: this.rule.label,
      referenceYear: this.rule.referenceYear,
      filingStatus: this.rule.filingStatus,
      monthsModeled: 1,
      baselineTaxCents: snapshot.totalTaxCents,
      incrementalTaxCents: 0,
      snapshot,
    }
    this.years.push(this.current)
  }

  private after(ordinary: number, preferred: number): BracketSnapshot {
    if (!this.current || !this.rule)
      throw new Error('Begin a tax month before recording activity.')
    return calculateBracketTax(
      this.assumptions,
      this.rule,
      this.current.calendarYear,
      this.seniors,
      cents(this.current.snapshot.ordinaryIncomeCents + ordinary),
      cents(this.current.snapshot.preferentialIncomeCents + preferred),
    )
  }

  incrementalTax(ordinary: number, preferred: number): number {
    if (!this.current) throw new Error('Missing current tax year.')
    return (
      this.after(ordinary, preferred).totalTaxCents -
      this.current.snapshot.totalTaxCents
    )
  }

  record(ordinary: number, preferred: number, description: string): number {
    if (!this.current) throw new Error('Missing current tax year.')
    const before = this.current.snapshot
    const after = this.after(ordinary, preferred)
    const incrementalTaxCents = after.totalTaxCents - before.totalTaxCents
    if (incrementalTaxCents < 0)
      throw new Error(
        'Nonnegative taxable activity must not reduce progressive taxes.',
      )
    this.events.push({
      calendarMonth: this.calendarMonth,
      description,
      ordinaryIncomeCents: ordinary,
      preferentialIncomeCents: preferred,
      incrementalTaxCents,
      deductionLostCents:
        before.seniorDeductionCents - after.seniorDeductionCents,
      ordinarySlices: differences(after.ordinarySlices, before.ordinarySlices),
      preferentialSlices: differences(
        after.preferentialSlices,
        before.preferentialSlices,
      ),
    })
    this.current.snapshot = after
    this.current.incrementalTaxCents =
      after.totalTaxCents - this.current.baselineTaxCents
    return incrementalTaxCents
  }

  result(): BracketTaxProjection {
    return { calendarYears: this.years, events: this.events }
  }
}
