import { describe, expect, it } from 'vitest'
import { calculateBracketTax } from './bracketTaxes'
import { federal2026Assumptions, federal2026Rule } from './federalTaxRules'
import type { FilingStatus } from './bracketTypes'
import { parseBrackets } from './bracketValidation'
import type { PlanIssue } from './types'

describe('federal bracket calculations', () => {
  it.each<[FilingStatus, number, number]>([
    ['single', 50_400, 5_800],
    ['married-joint', 100_800, 11_600],
    ['married-separate', 384_350, 103_291.75],
    ['head-of-household', 67_450, 7_740],
    ['surviving-spouse', 100_800, 11_600],
  ])(
    'matches IRS 2026 ordinary boundary examples for %s',
    (status, taxable, tax) => {
      const rule = federal2026Rule(status)
      const result = calculateBracketTax(
        federal2026Assumptions(status),
        rule,
        2026,
        0,
        taxable * 100 + rule.standardDeductionCents,
        0,
      )
      expect(result.totalTaxCents).toBe(Math.round(tax * 100))
      expect(
        result.ordinarySlices.reduce(
          (sum, slice) => sum + slice.amountCents,
          0,
        ),
      ).toBe(taxable * 100)
    },
  )

  it('uses deductions before brackets and retains unused deduction for gains', () => {
    const settings = federal2026Assumptions()
    const rule = settings.rules[0]!
    const result = calculateBracketTax(
      settings,
      rule,
      2026,
      0,
      1_000_000,
      6_000_000,
    )
    expect(result.ordinaryTaxableCents).toBe(0)
    expect(result.preferentialTaxableCents).toBe(5_390_000)
    expect(result.totalTaxCents).toBe(66_750)
    expect(
      calculateBracketTax(settings, rule, 2026, 0, 1_610_000, 0).totalTaxCents,
    ).toBe(0)
  })

  it('stacks gains and qualified dividends above ordinary income and reprices earlier gains', () => {
    const settings = federal2026Assumptions()
    const rule = { ...settings.rules[0]!, standardDeductionCents: 0 }
    const before = calculateBracketTax(
      settings,
      rule,
      2026,
      0,
      4_800_000,
      1_000_000,
    )
    const after = calculateBracketTax(
      settings,
      rule,
      2026,
      0,
      4_900_000,
      1_000_000,
    )
    expect(before.preferentialTaxCents).toBe(128_250)
    expect(after.preferentialTaxCents).toBe(143_250)
    expect(after.totalTaxCents - before.totalTaxCents).toBe(27_000)
    expect(after.ordinaryRoomCents).toBe(140_000)
    expect(after.nextOrdinaryRate).toBe(0.12)
  })

  it.each([
    ['single', 1, 7_500_000, 23_320],
    ['married-joint', 2, 15_000_000, 24_640],
  ] as const)(
    'includes the senior phaseout tax effect for %s',
    (status, seniors, baseline, delta) => {
      const settings = federal2026Assumptions(status)
      const rule = settings.rules[0]!
      const before = calculateBracketTax(
        settings,
        rule,
        2026,
        seniors,
        baseline,
        0,
      )
      const after = calculateBracketTax(
        settings,
        rule,
        2026,
        seniors,
        baseline + 100_000,
        0,
      )
      expect(before.seniorDeductionCents).toBe(seniors * 600_000)
      expect(after.seniorDeductionCents).toBe(seniors * 594_000)
      expect(after.totalTaxCents - before.totalTaxCents).toBe(delta)
    },
  )

  it('expires the senior deduction after 2028, excludes separate returns and honors MAGI adjustments', () => {
    const settings = federal2026Assumptions()
    const rule = { ...settings.rules[0]!, magiAdjustmentCents: 10_000_000 }
    expect(
      calculateBracketTax(settings, rule, 2026, 1, 7_500_000, 0)
        .seniorDeductionCents,
    ).toBe(0)
    expect(
      calculateBracketTax(settings, settings.rules[0]!, 2028, 1, 1_000_000, 0)
        .seniorDeductionCents,
    ).toBe(600_000)
    expect(
      calculateBracketTax(settings, settings.rules[0]!, 2029, 1, 1_000_000, 0)
        .seniorDeductionCents,
    ).toBe(0)
    expect(
      calculateBracketTax(
        settings,
        federal2026Rule('married-separate'),
        2026,
        1,
        1_000_000,
        0,
      ).seniorDeductionCents,
    ).toBe(0)
  })

  it('applies manual deductions only inside their inclusive year range', () => {
    const settings = federal2026Assumptions()
    settings.deductions = [
      {
        id: 'temporary',
        label: 'Temporary',
        startYear: 2027,
        endYear: 2028,
        amountCents: 300_000,
      },
    ]
    for (const year of [2026, 2027, 2028, 2029]) {
      const result = calculateBracketTax(
        settings,
        settings.rules[0]!,
        year,
        0,
        5_000_000,
        0,
      )
      expect(result.manualDeductionCents).toBe(
        year === 2027 || year === 2028 ? 300_000 : 0,
      )
    }
  })

  it('caps preferential tax at ordinary treatment when customized tables make that cheaper', () => {
    const settings = federal2026Assumptions()
    const rule = {
      ...settings.rules[0]!,
      standardDeductionCents: 0,
      preferentialBrackets: [{ upToCents: null, rate: 0.2 }],
    }
    expect(
      calculateBracketTax(settings, rule, 2026, 0, 0, 100_000).totalTaxCents,
    ).toBe(10_000)
  })

  it('keeps cent-level net proceeds monotone around phaseouts and bracket boundaries', () => {
    const settings = federal2026Assumptions('married-joint')
    const rule = {
      ...settings.rules[0]!,
      standardDeductionCents: 0,
      age65DeductionCents: 0,
    }
    for (const baseline of [15_000_000, 25_000_000, 21_140_000]) {
      let priorNet = -Infinity
      for (let amount = 0; amount <= 150; amount++) {
        const tax = calculateBracketTax(
          settings,
          rule,
          2026,
          2,
          baseline + amount,
          300_000,
        ).totalTaxCents
        const net = amount - tax
        expect(net).toBeGreaterThanOrEqual(priorNet)
        priorNet = net
      }
    }
  })

  it('rejects invalid ceilings, rate shapes, duplicate dates, reversed dates and unsafe totals', () => {
    const settings = federal2026Assumptions()
    const invalid = {
      ...settings,
      rules: [
        {
          ...settings.rules[0]!,
          ordinaryBrackets: [
            { upToCents: 100, rate: 0.2 },
            { upToCents: 50, rate: 0.1 },
          ],
        },
        settings.rules[0]!,
      ],
      deductions: [
        {
          id: 'x',
          label: 'X',
          startYear: 2030,
          endYear: 2029,
          amountCents: 100,
        },
      ],
    }
    const errors: PlanIssue[] = []
    parseBrackets(invalid, undefined, errors)
    expect(errors.map((error) => error.path)).toEqual(
      expect.arrayContaining([
        'taxes.brackets.rules.0.ordinaryBrackets.1.upToCents',
        'taxes.brackets.rules.0.ordinaryBrackets.1.rate',
        'taxes.brackets.rules.1.effectiveYear',
        'taxes.brackets.deductions.0.endYear',
      ]),
    )
    expect(() =>
      calculateBracketTax(
        settings,
        settings.rules[0]!,
        2026,
        0,
        Number.MAX_SAFE_INTEGER,
        1,
      ),
    ).toThrow()
    const excessive = {
      ...settings,
      seniorDeduction: { ...settings.seniorDeduction, phaseoutRate: 0.9 },
    }
    const rateErrors: PlanIssue[] = []
    parseBrackets(excessive, undefined, rateErrors)
    expect(
      rateErrors.some((error) => error.message.includes('marginal effect')),
    ).toBe(true)
  })
})
