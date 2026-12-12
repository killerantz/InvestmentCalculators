import type {
  FilingStatus,
  PlanBracketAssumptions,
  TaxBracket,
  TaxRuleSet,
} from './bracketTypes'

export const federalTaxSources = {
  brackets: 'https://www.irs.gov/irb/2025-45_IRB#REV-PROC-2025-32',
  seniors:
    'https://www.irs.gov/newsroom/check-your-eligibility-for-the-new-enhanced-deduction-for-seniors',
  seniorFormula: 'https://www.law.cornell.edu/uscode/text/26/151',
} as const

export const filingStatuses: readonly { value: FilingStatus; label: string }[] =
  [
    { value: 'single', label: 'Single' },
    { value: 'married-joint', label: 'Married filing jointly' },
    { value: 'married-separate', label: 'Married filing separately' },
    { value: 'head-of-household', label: 'Head of household' },
    { value: 'surviving-spouse', label: 'Qualifying surviving spouse' },
  ]

function brackets(limits: number[], rates: number[]): TaxBracket[] {
  return rates.map((rate, index) => ({
    upToCents: limits[index] === undefined ? null : limits[index] * 100,
    rate,
  }))
}

/** IRS Rev. Proc. 2025-32 sections 4.01, 4.03 and 4.14; no future indexing. */
export function federal2026Rule(filingStatus: FilingStatus): TaxRuleSet {
  const jointTable =
    filingStatus === 'married-joint' || filingStatus === 'surviving-spouse'
  const head = filingStatus === 'head-of-household'
  const separate = filingStatus === 'married-separate'
  const ordinary = jointTable
    ? [24800, 100800, 211400, 403550, 512450, 768700]
    : head
      ? [17700, 67450, 105700, 201750, 256200, 640600]
      : [12400, 50400, 105700, 201775, 256225, separate ? 384350 : 640600]
  const preferred = jointTable
    ? [98900, 613700]
    : head
      ? [66200, 579600]
      : [49450, separate ? 306850 : 545500]
  return {
    id: 'federal-2026',
    label: '2026 federal starting rules',
    referenceYear: 2026,
    effectiveYear: 2026,
    filingStatus,
    standardDeductionCents: (jointTable ? 32200 : head ? 24150 : 16100) * 100,
    age65DeductionCents: (jointTable || separate ? 1650 : 2050) * 100,
    ordinaryBrackets: brackets(
      ordinary,
      [0.1, 0.12, 0.22, 0.24, 0.32, 0.35, 0.37],
    ),
    preferentialBrackets: brackets(preferred, [0, 0.15, 0.2]),
    otherOrdinaryIncomeCents: 0,
    otherPreferentialIncomeCents: 0,
    magiAdjustmentCents: 0,
  }
}

export function federal2026Assumptions(
  status: FilingStatus = 'single',
): PlanBracketAssumptions {
  return {
    rules: [federal2026Rule(status)],
    seniorDeduction: {
      startYear: 2025,
      endYear: 2028,
      amountPerPersonCents: 600_000,
      singlePhaseoutCents: 7_500_000,
      jointPhaseoutCents: 15_000_000,
      phaseoutRate: 0.06,
    },
    deductions: [],
  }
}
