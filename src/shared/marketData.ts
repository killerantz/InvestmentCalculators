export const marketFields = [
  'name',
  'kind',
  'exchange',
  'currency',
  'sector',
  'region',
  'price',
  'pe',
  'eps',
  'yield',
  'beta',
] as const
export type MarketField = (typeof marketFields)[number]
export type MarketProvider = 'fmp' | 'twelve'
export function isMarketSymbol(value: unknown): value is string {
  return typeof value === 'string' && /^[A-Z0-9][A-Z0-9.^=-]{0,39}$/.test(value)
}
export const marketFieldLabels: Record<MarketField, string> = {
  name: 'Asset name',
  kind: 'Security type',
  exchange: 'Exchange / identifier',
  currency: 'Currency',
  sector: 'Sector / exposure',
  region: 'Region',
  price: 'Current price / NAV',
  pe: 'Trailing P/E',
  eps: 'Trailing 12-month EPS',
  yield: 'Observed yield (%)',
  beta: 'Beta',
}
export type MarketObservation = {
  value: string
  source: string
  asOf: string
  retrievedAt: string
  definition: string
}
export type MarketObservations = Partial<Record<MarketField, MarketObservation>>
export type MarketSnapshot = {
  provider: MarketProvider
  symbol: string
  exchange: string
  observations: MarketObservations
  warnings: string[]
  cached: boolean
}
export type MarketStatus = {
  providers: {
    id: MarketProvider
    configured: boolean
    dailyUsed: number
    dailyLimit: number
    minuteUsed: number
    minuteLimit: number
  }[]
}

export function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}
export function isMarketObservations(
  value: unknown,
): value is MarketObservations {
  return (
    isRecord(value) &&
    Object.keys(value).every((key) => {
      if (!marketFields.some((field) => field === key)) return false
      const item = value[key]
      return (
        isRecord(item) &&
        Object.keys(item).length === 5 &&
        ['value', 'source', 'asOf', 'retrievedAt', 'definition'].every(
          (field) =>
            typeof item[field] === 'string' && item[field].length <= 1000,
        ) &&
        (key !== 'kind' ||
          ['stock', 'etf', 'mutual-fund', 'bond'].includes(String(item.value)))
      )
    })
  )
}
export function isMarketSnapshot(value: unknown): value is MarketSnapshot {
  return (
    isRecord(value) &&
    (value.provider === 'fmp' || value.provider === 'twelve') &&
    isMarketSymbol(value.symbol) &&
    typeof value.exchange === 'string' &&
    value.exchange.length <= 80 &&
    typeof value.cached === 'boolean' &&
    isMarketObservations(value.observations) &&
    Array.isArray(value.warnings) &&
    value.warnings.length <= 20 &&
    value.warnings.every(
      (warning: unknown) =>
        typeof warning === 'string' && warning.length <= 1000,
    )
  )
}
export function isMarketStatus(value: unknown): value is MarketStatus {
  return (
    isRecord(value) &&
    Array.isArray(value.providers) &&
    value.providers.length === 2 &&
    new Set(
      value.providers.map((item: unknown) => (isRecord(item) ? item.id : '')),
    ).size === 2 &&
    value.providers.every(
      (item: unknown) =>
        isRecord(item) &&
        (item.id === 'fmp' || item.id === 'twelve') &&
        typeof item.configured === 'boolean' &&
        ['dailyUsed', 'dailyLimit', 'minuteUsed', 'minuteLimit'].every(
          (key) =>
            typeof item[key] === 'number' &&
            Number.isSafeInteger(item[key]) &&
            item[key] >= 0,
        ),
    )
  )
}
