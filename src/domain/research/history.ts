export type HistoryPoint = { month: string; value: number }
export type HistorySummary = {
  annualizedReturn: number
  annualizedVolatility: number | null
  maximumDrawdown: number
  returns: readonly { month: string; value: number }[]
}

export function summarizeHistory(
  points: readonly HistoryPoint[],
): { ok: true; value: HistorySummary } | { ok: false; error: string } {
  const first = points[0]
  const last = points.at(-1)
  if (points.length < 2 || !first || !last)
    return {
      ok: false,
      error: 'Enter at least two consecutive monthly observations.',
    }
  let priorMonth = -1
  for (const point of points) {
    if (
      !/^(?!0000)\d{4}-(0[1-9]|1[0-2])$/.test(point.month) ||
      !Number.isFinite(point.value) ||
      point.value <= 0
    )
      return {
        ok: false,
        error: 'History requires YYYY-MM dates and positive finite values.',
      }
    const month =
      Number(point.month.slice(0, 4)) * 12 + Number(point.month.slice(5)) - 1
    if (priorMonth !== -1 && month !== priorMonth + 1)
      return {
        ok: false,
        error:
          'History must be chronological, unique, and monthly without gaps.',
      }
    priorMonth = month
  }
  const returns: { month: string; value: number }[] = []
  let previous = first
  for (const point of points.slice(1)) {
    returns.push({
      month: point.month,
      value: point.value / previous.value - 1,
    })
    previous = point
  }
  const mean =
    returns.reduce((sum, point) => sum + point.value, 0) / returns.length
  const annualizedVolatility =
    returns.length < 2
      ? null
      : Math.sqrt(
          (returns.reduce((sum, point) => sum + (point.value - mean) ** 2, 0) /
            (returns.length - 1)) *
            12,
        )
  let peak = first.value
  let maximumDrawdown = 0
  for (const point of points) {
    peak = Math.max(peak, point.value)
    maximumDrawdown = Math.max(maximumDrawdown, 1 - point.value / peak)
  }
  const annualizedReturn = Math.expm1(
    ((Math.log(last.value) - Math.log(first.value)) * 12) / returns.length,
  )
  if (
    !Number.isFinite(annualizedReturn) ||
    (annualizedVolatility !== null && !Number.isFinite(annualizedVolatility))
  )
    return {
      ok: false,
      error: 'History exceeds the supported calculation range.',
    }
  return {
    ok: true,
    value: { annualizedReturn, annualizedVolatility, maximumDrawdown, returns },
  }
}

export function correlateHistories(
  left: HistorySummary,
  right: HistorySummary,
): { observations: number; correlation: number | null } {
  const other = new Map(
    right.returns.map((point) => [point.month, point.value]),
  )
  const pairs = left.returns.flatMap((point) => {
    const value = other.get(point.month)
    return value === undefined ? [] : [[point.value, value] as const]
  })
  if (pairs.length < 3) return { observations: pairs.length, correlation: null }
  const mean = (index: 0 | 1) =>
    pairs.reduce((sum, pair) => sum + pair[index], 0) / pairs.length
  const x = mean(0)
  const y = mean(1)
  let covariance = 0
  let varianceX = 0
  let varianceY = 0
  for (const pair of pairs) {
    covariance += (pair[0] - x) * (pair[1] - y)
    varianceX += (pair[0] - x) ** 2
    varianceY += (pair[1] - y) ** 2
  }
  const denominator = Math.sqrt(varianceX) * Math.sqrt(varianceY)
  const correlation = covariance / denominator
  return {
    observations: pairs.length,
    correlation:
      denominator === 0 || !Number.isFinite(correlation)
        ? null
        : Math.max(-1, Math.min(1, correlation)),
  }
}
