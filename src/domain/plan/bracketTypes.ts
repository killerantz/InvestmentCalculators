export type FilingStatus =
  | 'single'
  | 'married-joint'
  | 'married-separate'
  | 'head-of-household'
  | 'surviving-spouse'

export type TaxBracket = { upToCents: number | null; rate: number }

/** One return's rules and outside-income assumptions, effective until replaced. */
export type TaxRuleSet = {
  id: string
  label: string
  effectiveYear: number
  referenceYear: number
  filingStatus: FilingStatus
  standardDeductionCents: number
  age65DeductionCents: number
  ordinaryBrackets: readonly TaxBracket[]
  preferentialBrackets: readonly TaxBracket[]
  otherOrdinaryIncomeCents: number
  otherPreferentialIncomeCents: number
  magiAdjustmentCents: number
}

export type DatedDeduction = {
  id: string
  label: string
  startYear: number
  endYear: number
  amountCents: number
}

export type SeniorDeductionRule = {
  startYear: number
  endYear: number
  amountPerPersonCents: number
  singlePhaseoutCents: number
  jointPhaseoutCents: number
  phaseoutRate: number
}

export type PlanBracketAssumptions = {
  rules: readonly TaxRuleSet[]
  seniorDeduction: SeniorDeductionRule
  deductions: readonly DatedDeduction[]
}

export type BracketSlice = TaxBracket & { amountCents: number }

export type BracketSnapshot = {
  ordinaryIncomeCents: number
  preferentialIncomeCents: number
  magiCents: number
  standardDeductionCents: number
  age65DeductionCents: number
  seniorDeductionCents: number
  manualDeductionCents: number
  ordinaryTaxableCents: number
  preferentialTaxableCents: number
  ordinaryTaxCents: number
  preferentialTaxCents: number
  totalTaxCents: number
  ordinarySlices: BracketSlice[]
  preferentialSlices: BracketSlice[]
  /** Taxable-income space, not a gross conversion recommendation. */
  ordinaryRoomCents: number | null
  nextOrdinaryRate: number
}

export type BracketTaxEvent = {
  calendarMonth: string
  description: string
  ordinaryIncomeCents: number
  preferentialIncomeCents: number
  incrementalTaxCents: number
  deductionLostCents: number
  ordinarySlices: BracketSlice[]
  preferentialSlices: BracketSlice[]
}

export type BracketCalendarYear = {
  calendarYear: number
  ruleId: string
  ruleLabel: string
  referenceYear: number
  filingStatus: FilingStatus
  monthsModeled: number
  baselineTaxCents: number
  incrementalTaxCents: number
  snapshot: BracketSnapshot
}

export type BracketTaxProjection = {
  calendarYears: BracketCalendarYear[]
  events: BracketTaxEvent[]
}
