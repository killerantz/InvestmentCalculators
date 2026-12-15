import { describe, expect, it } from 'vitest'
import { correlateHistories, summarizeHistory } from './history'

describe('monthly total-return research', () => {
  it('calculates compound return, sample volatility and month-end drawdown', () => {
    const result = summarizeHistory([
      { month: '2025-01', value: 100 },
      { month: '2025-02', value: 110 },
      { month: '2025-03', value: 88 },
    ])
    expect(result.ok).toBe(true)
    if (!result.ok) throw new Error(result.error)
    expect(result.value.annualizedReturn).toBeCloseTo(0.88 ** 6 - 1)
    expect(result.value.annualizedVolatility).toBeCloseTo(Math.sqrt(0.045 * 12))
    expect(result.value.maximumDrawdown).toBeCloseTo(0.2)
    expect(result.value.returns.map((point) => point.month)).toEqual([
      '2025-02',
      '2025-03',
    ])
  })

  it.each([
    [{ month: '2025-01', value: 100 }],
    [
      { month: '2025-01', value: 100 },
      { month: '2025-03', value: 102 },
    ],
    [
      { month: '2025-02', value: 100 },
      { month: '2025-01', value: 102 },
    ],
    [
      { month: '2025-01', value: 100 },
      { month: '2025-01', value: 102 },
    ],
    [
      { month: '2025-00', value: 100 },
      { month: '2025-01', value: 102 },
    ],
    [
      { month: '2025-01', value: 0 },
      { month: '2025-02', value: 102 },
    ],
    [
      { month: '2025-01', value: 100 },
      { month: '2025-02', value: Infinity },
    ],
  ])('rejects invalid or nonconsecutive history %#', (...points) => {
    expect(summarizeHistory(points).ok).toBe(false)
  })

  it('aligns correlation by return month and does not fabricate constant-series correlation', () => {
    const summary = (values: number[], start: number) => {
      const result = summarizeHistory(
        values.map((value, index) => ({
          month: `2025-${String(start + index).padStart(2, '0')}`,
          value,
        })),
      )
      if (!result.ok) throw new Error(result.error)
      return result.value
    }
    const left = summary([100, 110, 99, 118.8, 118.8], 1)
    const right = summary([200, 180, 216, 216], 2)
    expect(correlateHistories(left, right)).toEqual({
      observations: 3,
      correlation: expect.closeTo(1),
    })
    expect(
      correlateHistories(left, summary([100, 100, 100, 100, 100], 1)),
    ).toEqual({
      observations: 4,
      correlation: null,
    })
  })
})
