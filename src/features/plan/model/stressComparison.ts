import { formatMoney } from '../../../shared/numbers'
import type { PlanDraft } from './draft'
import { compareStrategies, strategyComparisonView } from './strategyComparison'
import { stressPlan, type StressDraft } from './stressDraft'
import { goalResultsView } from './goalDraft'

export function compareStress(plan: PlanDraft, stress: StressDraft) {
  const original = compareStrategies(plan)
  if (!original.ok) return original
  const transformed = stressPlan(plan, stress)
  if (!transformed.ok) return transformed
  const stressed = compareStrategies(transformed.plan, transformed.returnPath)
  if (!stressed.ok) return stressed
  const pairs = original.results.map((base, index) => {
    const changed = stressed.results[index]
    if (!changed || changed.id !== base.id)
      throw new Error('Stress strategies must match the original strategies.')
    return { base, changed }
  })
  return {
    ok: true as const,
    pairs,
    results: pairs.flatMap(({ base, changed }) => [
      { ...base, id: `original:${base.id}`, label: `Original - ${base.label}` },
      {
        ...changed,
        id: `stress:${changed.id}`,
        label: `${stress.label} - ${changed.label}`,
      },
    ]),
  }
}

export function stressComparisonView(
  outcome: Extract<ReturnType<typeof compareStress>, { ok: true }>,
  metric: 'balance' | 'growth' | 'tax',
) {
  return {
    chart: strategyComparisonView(outcome.results, metric).chart,
    goals: goalResultsView(outcome.results),
    summary: {
      caption:
        'Original versus stressed outcomes, paired by withdrawal/conversion strategy',
      columns: [
        'Strategy',
        'Original months',
        'Stressed months',
        'Original ending assets',
        'Stressed assets at original end',
        'Stressed final assets',
        'Original growth',
        'Stressed growth',
        'Original tax assessed',
        'Stressed tax assessed',
        'Original unmet spending',
        'Stressed unmet spending',
        'Stressed first unmet spending',
        'Original unpaid tax',
        'Stressed unpaid tax',
        "Original ending assets (today's $)",
        "Stressed assets at original end (today's $)",
        "Stressed final assets (today's $)",
      ],
      rows: outcome.pairs.map(({ base, changed }) => {
        const a = base.projection
        const b = changed.projection
        const common = b.monthly[a.monthly.length - 1]
        if (!common)
          throw new Error(
            'A stress scenario must include the original horizon.',
          )
        return {
          id: base.id,
          cells: [
            base.label,
            String(a.monthly.length),
            String(b.monthly.length),
            formatMoney(a.totals.closingBalanceCents),
            formatMoney(common.closingBalanceCents),
            formatMoney(b.totals.closingBalanceCents),
            formatMoney(a.totals.growthCents),
            formatMoney(b.totals.growthCents),
            formatMoney(a.taxes?.totals.taxAssessedCents ?? 0),
            formatMoney(b.taxes?.totals.taxAssessedCents ?? 0),
            formatMoney(a.totals.shortfallCents),
            formatMoney(b.totals.shortfallCents),
            b.firstShortfallMonth === null
              ? 'None'
              : b.monthly[b.firstShortfallMonth - 1]!.calendarMonth,
            formatMoney(a.taxes?.totals.unpaidTaxCents ?? 0),
            formatMoney(b.taxes?.totals.unpaidTaxCents ?? 0),
            formatMoney(a.totals.realClosingBalanceCents),
            formatMoney(common.realClosingBalanceCents),
            formatMoney(b.totals.realClosingBalanceCents),
          ],
        }
      }),
    },
  }
}
