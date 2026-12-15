import { runPortfolioProjection } from '../../../domain/portfolio'
import type {
  PortfolioAssetInput,
  PortfolioProjection,
} from '../../../domain/portfolio'
import {
  formatMoney,
  parseMoney,
  parsePercentage,
} from '../../../shared/numbers'
import type { ComparisonChartProps, DataTableProps } from '@ui'
import type { ResearchDraft } from './library'
import { finiteNumber, percent } from './comparison'

export function evaluateMixes(draft: ResearchDraft) {
  const errors: string[] = []
  const settings = draft.settings
  function money(text: string, label: string) {
    const parsed = parseMoney(text)
    if (!parsed.ok) {
      errors.push(`${label}: ${parsed.error}`)
      return 0
    }
    return parsed.value
  }
  function rate(text: string, label: string) {
    const parsed = parsePercentage(text)
    if (!parsed.ok) {
      errors.push(`${label}: ${parsed.error}`)
      return NaN
    }
    return parsed.value
  }
  const starting = money(settings.startingAmount, 'Starting investment')
  const contribution = money(settings.contribution, 'Monthly contribution')
  const target = settings.target.trim()
    ? money(settings.target, 'Final balance target')
    : null
  const ordinaryTaxRate = rate(settings.ordinaryTax, 'Ordinary-income tax rate')
  const qualifiedDividendTaxRate = rate(
    settings.qualifiedTax,
    'Qualified-dividend tax rate',
  )
  const realizedGainTaxRate = rate(settings.gainTax, 'Realized-gain tax rate')
  const months = finiteNumber(settings.months)
  if (
    months === undefined ||
    !Number.isInteger(months) ||
    months < 1 ||
    months > 1200
  )
    errors.push('Projection months must be a whole number from 1 to 1200.')
  if (!draft.mixes.length) errors.push('Add at least one portfolio mix.')
  const results: {
    id: string
    name: string
    projection: PortfolioProjection
    largestWeight: number
  }[] = []
  for (const mix of draft.mixes) {
    const before = errors.length
    if (!mix.name.trim()) errors.push('Every mix needs a name.')
    const units = mix.weights.map((holding) => {
      if (
        !/^\d+(?:\.\d{1,4})?$/.test(holding.weight.trim()) ||
        Number(holding.weight) > 100
      ) {
        errors.push(
          `${mix.name}: weights must be 0-100%, with at most four decimal places.`,
        )
        return 0
      }
      return Math.round(Number(holding.weight) * 10000)
    })
    if (units.reduce((sum, unit) => sum + unit, 0) !== 1000000)
      errors.push(`${mix.name}: asset weights must total exactly 100%.`)
    const values = units.map((unit) =>
      Number((BigInt(starting) * BigInt(unit)) / 1000000n),
    )
    let remaining = starting - values.reduce((sum, value) => sum + value, 0)
    // Distribute cent-rounding residue only among positive-weight holdings.
    for (const [index, unit] of units.entries()) {
      const value = values[index]
      if (unit > 0 && value !== undefined && remaining > 0) {
        values[index] = value + 1
        remaining--
      }
    }
    const assets: PortfolioAssetInput[] = []
    mix.weights.forEach((holding, index) => {
      const unit = units[index]
      const value = values[index]
      if (unit === undefined || value === undefined)
        throw new Error('Allocation arrays do not match holdings.')
      const asset = draft.assets.find((item) => item.id === holding.assetId)
      if (!asset) {
        errors.push(`${mix.name}: a referenced asset is missing.`)
        return
      }
      if (unit === 0) return
      if (!asset.name.trim())
        errors.push(`${mix.name}: every allocated asset needs a name.`)
      if (asset.currency.trim().toUpperCase() !== 'USD')
        errors.push(
          `${mix.name} / ${asset.name}: scenarios require USD assets; FX is not modeled.`,
        )
      if (asset.payoutType !== 'stock' && asset.payoutType !== 'bond') {
        errors.push(
          `${asset.name}: choose stock dividends or bond interest for scenario tax treatment.`,
        )
        return
      }
      assets.push({
        id: asset.id,
        name: asset.name,
        type: asset.payoutType,
        marketValueCents: value,
        costBasisCents: value,
        targetWeight: unit / 1000000,
        annualPriceGrowthRate: rate(
          asset.priceGrowth,
          `${asset.name} price-growth assumption`,
        ),
        annualDistributionYield: rate(
          asset.distributionYield,
          `${asset.name} distribution-yield assumption`,
        ),
        qualifiedDividendShare: rate(
          asset.qualifiedShare,
          `${asset.name} qualified share`,
        ),
      })
    })
    if (errors.length !== before || errors.length) continue
    if (
      mix.rebalance !== 'none' &&
      mix.rebalance !== 'annual' &&
      mix.rebalance !== 'threshold'
    ) {
      errors.push(`${mix.name}: choose a supported rebalancing policy.`)
      continue
    }
    if (mix.distributions !== 'reinvest' && mix.distributions !== 'retain') {
      errors.push(`${mix.name}: choose a supported distribution policy.`)
      continue
    }
    const outcome = runPortfolioProjection({
      startMonth: settings.startMonth,
      months,
      ordinaryTaxRate,
      qualifiedDividendTaxRate,
      realizedGainTaxRate,
      accounts: [
        {
          id: mix.id,
          name: mix.name,
          startingCashCents: 0,
          monthlyContributionCents: contribution,
          newCashMode: 'invest',
          distributionMode: mix.distributions,
          rebalance: mix.rebalance,
          driftThreshold: rate(mix.threshold, `${mix.name} drift threshold`),
          assets,
        },
      ],
    })
    if (!outcome.ok) {
      errors.push(
        ...outcome.errors.map(
          (error) => `${mix.name} / ${error.path}: ${error.message}`,
        ),
      )
    } else
      results.push({
        id: mix.id,
        name: mix.name,
        projection: outcome.projection,
        largestWeight: Math.max(...units) / 1000000,
      })
  }
  if (
    target !== null &&
    results.some(
      (item) =>
        !Number.isSafeInteger(item.projection.totals.equityCents - target),
    )
  )
    errors.push(
      'The target gap exceeds the supported monetary range. Reduce the target or balances.',
    )
  const summary: DataTableProps = {
    caption:
      'Alternative mixes of the same money (nominal USD, not additive holdings)',
    columns: [
      'Mix',
      'Starting investment',
      'Contributions',
      'Ending equity',
      'Target gap / surplus',
      'Tax assessed',
      'Unpaid tax',
      'Gross sales turnover',
      'Rebalances',
      'Largest starting position',
    ],
    rows: errors.length
      ? []
      : results.map((item) => {
          const totals = item.projection.totals
          return {
            id: item.id,
            cells: [
              item.name,
              formatMoney(starting),
              formatMoney(totals.contributionsCents),
              formatMoney(totals.equityCents),
              target === null
                ? 'No target'
                : formatMoney(totals.equityCents - target),
              formatMoney(totals.taxAssessedCents),
              formatMoney(totals.taxLiabilityCents),
              formatMoney(totals.salesCents),
              String(totals.rebalanceCount),
              percent(item.largestWeight),
            ],
          }
        }),
  }
  const chart: ComparisonChartProps = {
    title: 'Portfolio mix equity under entered assumptions',
    xLabel: 'Elapsed months',
    yLabel: 'Nominal USD',
    formatValue: (value) => formatMoney(Math.round(value * 100)),
    series: errors.length
      ? []
      : results.map((item) => ({
          id: item.id,
          label: item.name,
          points: [
            { x: 0, y: starting / 100 },
            ...item.projection.monthly.map((row) => ({
              x: row.month,
              y: row.equityCents / 100,
            })),
          ],
        })),
  }
  const annual: DataTableProps = {
    caption: 'Annual mix outcomes',
    columns: [
      'Mix',
      'From',
      'Through',
      'Ending equity',
      'Price growth',
      'Distributions',
      'Tax assessed',
      'Sales turnover',
    ],
    rows: errors.length
      ? []
      : results.flatMap((item) =>
          item.projection.annual.map((row) => ({
            id: `${item.id}:${row.year}`,
            cells: [
              item.name,
              row.startMonth,
              row.endMonth,
              formatMoney(row.equityCents),
              formatMoney(row.growthCents),
              formatMoney(
                row.qualifiedDividendsCents +
                  row.ordinaryDividendsCents +
                  row.interestCents,
              ),
              formatMoney(row.taxAssessedCents),
              formatMoney(row.salesCents),
            ],
          })),
        ),
  }
  return { errors, summary, chart, annual }
}
