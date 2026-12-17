import {
  correlateHistories,
  summarizeHistory,
} from '../../../domain/research/history'
import type {
  HistoryPoint,
  HistorySummary,
} from '../../../domain/research/history'
import type { ComparisonChartProps, DataTableProps } from '@ui'
import type { AssetDraft } from './library'
import { marketFields } from '../../../shared/marketData'

export const percent = (value: number) => `${(value * 100).toFixed(2)}%`
export function finiteNumber(text: string): number | undefined {
  return /^-?(?:\d+(?:\.\d*)?|\.\d+)$/.test(text.trim()) &&
    Number.isFinite(Number(text))
    ? Number(text)
    : undefined
}
export function parseHistory(text: string): HistoryPoint[] {
  return text.split(',').map((entry) => {
    const [month = '', value, extra] = entry.trim().split(':')
    return {
      month: month.trim(),
      value: extra === undefined ? (finiteNumber(value ?? '') ?? NaN) : NaN,
    }
  })
}

export function compareAssets(assets: readonly AssetDraft[]) {
  const errors: string[] = []
  if (assets.length < 2) errors.push('Select at least two assets to compare.')
  const metrics = [
    ['price', 'Price / NAV', 0],
    ['pe', 'Trailing P/E', 0],
    ['eps', 'TTM EPS', -Infinity],
    ['yield', 'Observed yield (%)', 0],
    ['beta', 'Beta', -Infinity],
    ['expenseRatio', 'Expense ratio (%)', 0],
  ] as const
  for (const asset of assets) {
    if (!asset.name.trim()) errors.push('Every selected asset needs a name.')
    if (!asset.currency.trim())
      errors.push(`${asset.name}: enter the quotation currency.`)
    const date = new Date(`${asset.asOf}T00:00:00Z`)
    if (
      asset.asOf &&
      (!/^(?!0000)\d{4}-\d{2}-\d{2}$/.test(asset.asOf) ||
        !Number.isFinite(date.getTime()) ||
        date.toISOString() !== `${asset.asOf}T00:00:00.000Z`)
    ) {
      errors.push(`${asset.name}: enter a valid snapshot date (YYYY-MM-DD).`)
    }
    for (const [key, label, min] of metrics) {
      if (!asset[key].trim()) continue
      const value = finiteNumber(asset[key])
      if (
        value === undefined ||
        value < min ||
        (key === 'expenseRatio' && value > 100)
      )
        errors.push(
          `${asset.name}: ${label} is invalid. Leave unavailable metrics blank.`,
        )
    }
  }
  const snapshotFields: readonly (readonly [
    Exclude<keyof AssetDraft, 'marketData'>,
    string,
  ])[] = [
    ['symbol', 'Symbol'],
    ['kind', 'Security type'],
    ['exchange', 'Exchange'],
    ['currency', 'Currency (prices / EPS are not FX-adjusted)'],
    ['sector', 'Sector / exposure'],
    ['region', 'Region'],
    ['source', 'Manual snapshot source'],
    ['asOf', 'Manual snapshot date'],
    ...metrics.map(([key, label]) => [key, label] as const),
    ['yieldBasis', 'Yield definition / period'],
    ['betaBasis', 'Beta basis'],
    ['rating', 'Sourced rating'],
    ['thesis', 'Thesis / goals'],
    ['governance', 'Governance evidence'],
    ['risks', 'Risks'],
    ['placement', 'Account-placement notes'],
  ]
  const snapshot: DataTableProps = {
    caption: 'Selected asset snapshots (observations, not forecasts)',
    columns: ['Metric', ...assets.map((asset) => asset.name)],
    rows: [
      ...snapshotFields.map(([key, label]) => ({
        id: key,
        cells: [
          label,
          ...assets.map((asset) => asset[key].trim() || 'Not supplied'),
        ],
      })),
      ...marketFields
        .filter((field) => assets.some((asset) => asset.marketData?.[field]))
        .map((field) => ({
          id: `${field}-provider`,
          cells: [
            `${field}: last applied provider observation`,
            ...assets.map((asset) => {
              const observation = asset.marketData?.[field]
              return observation
                ? `${observation.value}; ${observation.source}; as-of ${observation.asOf || 'not supplied'}; retrieved ${observation.retrievedAt}; ${observation.definition}${asset[field] === observation.value ? '' : '; current value manually changed'}`
                : 'Not supplied'
            }),
          ],
        })),
    ],
  }
  const histories: {
    asset: AssetDraft
    points: HistoryPoint[]
    summary: HistorySummary
    first: HistoryPoint
    last: HistoryPoint
  }[] = []
  for (const asset of assets.filter((item) => item.history.trim())) {
    if (!asset.historySource.trim()) {
      errors.push(
        `${asset.name}: identify the historical source and adjustment methodology.`,
      )
      continue
    }
    const points = parseHistory(asset.history)
    const parsed = summarizeHistory(points)
    if (!parsed.ok) errors.push(`${asset.name}: ${parsed.error}`)
    else {
      const first = points[0]
      const last = points.at(-1)
      if (!first || !last)
        throw new Error('Validated history has no observations.')
      histories.push({ asset, points, summary: parsed.value, first, last })
    }
  }
  const start = histories
    .map((item) => item.first.month)
    .sort()
    .at(-1)
  const end = histories.map((item) => item.last.month).sort()[0]
  const common = histories.flatMap((item) => {
    const points = item.points.filter(
      (point) => start && end && point.month >= start && point.month <= end,
    )
    const summary = summarizeHistory(points)
    if (!summary.ok) return []
    const first = points[0]
    const last = points.at(-1)
    if (!first || !last)
      throw new Error('Validated history has no observations.')
    return [{ ...item, points, first, last, summary: summary.value }]
  })
  if (histories.length > 1 && common.length !== histories.length)
    errors.push(
      'Historical series need at least two consecutive observations in their common window.',
    )
  if (
    new Set(histories.map((item) => item.asset.currency.trim().toUpperCase()))
      .size > 1
  )
    errors.push(
      'Historical comparisons require the same currency. Convert to a common currency before importing.',
    )
  const history: DataTableProps = {
    caption:
      'Historical total returns over the common window (not predictions)',
    columns: [
      'Asset',
      'From',
      'Through',
      'Monthly returns',
      'Annualized return',
      'Annualized volatility',
      'Maximum month-end drawdown',
    ],
    rows: common.map((item) => ({
      id: item.asset.id,
      cells: [
        item.asset.name,
        item.first.month,
        item.last.month,
        String(item.summary.returns.length),
        percent(item.summary.annualizedReturn),
        item.summary.annualizedVolatility === null
          ? 'Insufficient history'
          : percent(item.summary.annualizedVolatility),
        percent(item.summary.maximumDrawdown),
      ],
    })),
  }
  const correlations: DataTableProps = {
    caption: 'Correlation of aligned monthly total returns',
    columns: ['Asset', 'Compared with', 'Paired returns', 'Correlation'],
    rows: common.flatMap((left, index) =>
      common.slice(index + 1).map((right) => {
        const result = correlateHistories(left.summary, right.summary)
        return {
          id: `${left.asset.id}:${right.asset.id}`,
          cells: [
            left.asset.name,
            right.asset.name,
            String(result.observations),
            result.correlation === null
              ? 'Unavailable (short or constant series)'
              : result.correlation.toFixed(3),
          ],
        }
      }),
    ),
  }
  const chart: ComparisonChartProps = {
    title: 'Historical total-return index (common start = 100)',
    xLabel: 'Months from common start',
    yLabel: 'Index',
    formatValue: (value) => value.toFixed(2),
    series: common.map((item) => ({
      id: item.asset.id,
      label: item.asset.name,
      points: item.points.map((point, index) => ({
        x: index,
        y: (point.value / item.first.value) * 100,
      })),
    })),
  }
  if (
    chart.series.some((series) =>
      series.points.some((point) => !Number.isFinite(point.y)),
    )
  )
    errors.push(
      'Historical normalization exceeds the supported calculation range.',
    )
  return { errors, snapshot, history, correlations, chart }
}
