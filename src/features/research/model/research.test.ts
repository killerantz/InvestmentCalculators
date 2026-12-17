import { describe, expect, it } from 'vitest'
import { compareAssets } from './comparison'
import { exampleResearch, newAsset, newResearch, removeAsset } from './library'
import {
  maximumLibraryBytes,
  parseLibrary,
  readLibrary,
  serializeLibrary,
} from './libraryFile'
import { evaluateMixes } from './scenarios'

describe('asset library files', () => {
  it('round-trips research notes, histories, mixes and unfinished assumptions', () => {
    const draft = exampleResearch()
    const asset = draft.assets[0]
    if (!asset) throw new Error('Missing fixture asset.')
    asset.governance = 'Review board independence and proxy statement.'
    asset.priceGrowth = 'unfinished'
    const serialized = serializeLibrary(draft)
    if (!serialized.ok) throw new Error(serialized.error)
    expect(parseLibrary(serialized.value)).toEqual({ ok: true, value: draft })
    expect(evaluateMixes(draft).errors.length).toBeGreaterThan(0)
  })

  it('rejects duplicate IDs, unsafe references, unknown fields and versions atomically', () => {
    const file = (library: unknown, version = 1) =>
      JSON.stringify({
        format: 'investment-calculators-asset-library',
        version,
        library,
      })
    const draft = exampleResearch()
    expect(parseLibrary(file(draft, 99)).ok).toBe(false)
    expect(parseLibrary(file({ ...draft, secret: 'unsupported' })).ok).toBe(
      false,
    )
    expect(
      parseLibrary(
        file({ ...draft, assets: [...draft.assets, draft.assets[0]] }),
      ).ok,
    ).toBe(false)
    expect(
      parseLibrary(
        file({
          ...draft,
          mixes: [
            {
              ...draft.mixes[0],
              weights: [{ assetId: '__proto__', weight: '100' }],
            },
          ],
        }),
      ).ok,
    ).toBe(false)
    expect(parseLibrary('{invalid').ok).toBe(false)
    expect(draft.assets).toHaveLength(2)
  })

  it('bounds files and surfaces read failures without replacing work', async () => {
    expect(parseLibrary(' '.repeat(maximumLibraryBytes + 1)).ok).toBe(false)
    expect(
      await readLibrary({
        size: maximumLibraryBytes + 1,
        text: () => {
          throw new Error('Must not read oversized file.')
        },
      }),
    ).toMatchObject({ ok: false })
    expect(
      await readLibrary({
        size: 10,
        text: () => Promise.reject(new Error('private file path')),
      }),
    ).toEqual({
      ok: false,
      error: 'The selected file could not be read. Nothing was changed.',
    })
  })

  it('removes asset references without silently redistributing allocations', () => {
    const draft = exampleResearch()
    removeAsset(draft, 'example-bonds')
    expect(draft.assets).toHaveLength(1)
    expect(draft.mixes[1]?.weights).toEqual([
      { assetId: 'example-equity', weight: '60' },
    ])
    expect(evaluateMixes(draft).errors.join(' ')).toContain('100%')
    expect(serializeLibrary(draft).ok).toBe(true)
  })
})

describe('asset comparisons', () => {
  it('normalizes the common window and preserves missing fundamentals as unavailable', () => {
    const draft = exampleResearch()
    const second = draft.assets[1]
    if (!second) throw new Error('Missing fixture asset.')
    second.history = '2025-02:101, 2025-03:100.5, 2025-04:102, 2025-05:103'
    const result = compareAssets(draft.assets)
    expect(result.errors).toEqual([])
    expect(result.snapshot.rows.find((row) => row.id === 'pe')?.cells).toEqual([
      'Trailing P/E',
      'Not supplied',
      'Not supplied',
    ])
    expect(result.history.rows.map((row) => row.cells.slice(1, 4))).toEqual([
      ['2025-02', '2025-04', '2'],
      ['2025-02', '2025-04', '2'],
    ])
    expect(result.chart.series.map((series) => series.points[0]?.y)).toEqual([
      100, 100,
    ])
    expect(result.correlations.rows[0]?.cells[3]).toContain('Unavailable')
  })

  it('reports malformed dates, numbers and histories without throwing', () => {
    const draft = exampleResearch()
    const first = draft.assets[0]
    if (!first) throw new Error('Missing fixture asset.')
    first.asOf = '2025-99-99'
    first.pe = 'unknown'
    first.history = '2025-01:100, 2025-03:105'
    const result = compareAssets(draft.assets)
    expect(result.errors.join(' ')).toContain('snapshot date')
    expect(result.errors.join(' ')).toContain('P/E')
    expect(result.errors.join(' ')).toContain('without gaps')
  })

  it('rejects mixed-currency historical comparisons and allows snapshot-only research', () => {
    const draft = exampleResearch()
    const first = draft.assets[0]
    if (!first) throw new Error('Missing fixture asset.')
    first.currency = 'EUR'
    expect(compareAssets(draft.assets).errors.join(' ')).toContain(
      'same currency',
    )
    first.history = ''
    expect(compareAssets(draft.assets).errors).toEqual([])
    expect(compareAssets([newAsset('a'), newAsset('b')]).chart.series).toEqual(
      [],
    )
  })
})

describe('independent portfolio mix scenarios', () => {
  it('uses the same money per mix, includes contributions and measures the final target gap', () => {
    const draft = exampleResearch()
    draft.settings = {
      ...draft.settings,
      months: '12',
      startingAmount: '1000',
      contribution: '10',
      target: '1200',
    }
    for (const asset of draft.assets) {
      asset.priceGrowth = '0'
      asset.distributionYield = '0'
    }
    const result = evaluateMixes(draft)
    expect(result.errors).toEqual([])
    expect(result.summary.rows).toHaveLength(2)
    for (const row of result.summary.rows) {
      expect(row.cells.slice(1, 5)).toEqual([
        '$1,000.00',
        '$120.00',
        '$1,120.00',
        '-$80.00',
      ])
    }
    expect(result.chart.series.map((series) => series.points[0])).toEqual([
      { x: 0, y: 1000 },
      { x: 0, y: 1000 },
    ])
    expect(result.chart.series.map((series) => series.points.at(-1))).toEqual([
      { x: 12, y: 1120 },
      { x: 12, y: 1120 },
    ])
  })

  it('reuses price-growth and tax accounting and compares different rebalancing policies', () => {
    const draft = exampleResearch()
    draft.settings.months = '24'
    draft.settings.gainTax = '20'
    const mix = draft.mixes[1]
    if (!mix) throw new Error('Missing fixture mix.')
    draft.mixes = [
      {
        ...structuredClone(mix),
        id: 'none',
        name: 'No rebalance',
        rebalance: 'none',
      },
      {
        ...structuredClone(mix),
        id: 'annual',
        name: 'Annual',
        rebalance: 'annual',
      },
      {
        ...structuredClone(mix),
        id: 'threshold',
        name: 'Threshold',
        rebalance: 'threshold',
        threshold: '0.1',
      },
    ]
    const result = evaluateMixes(draft)
    expect(result.errors).toEqual([])
    expect(result.summary.rows[0]?.cells[8]).toBe('0')
    expect(result.summary.rows[1]?.cells[8]).toBe('2')
    expect(Number(result.summary.rows[2]?.cells[8])).toBeGreaterThan(2)
    expect(result.summary.rows[1]?.cells[5]).not.toBe('$0.00')
  })

  it('preserves the starting cent when allocations require rounding', () => {
    const draft = exampleResearch()
    draft.settings.startingAmount = '0.01'
    draft.settings.months = '1'
    for (const asset of draft.assets) {
      asset.priceGrowth = '0'
      asset.distributionYield = '0'
    }
    const mix = draft.mixes[1]
    if (!mix) throw new Error('Missing fixture mix.')
    draft.mixes = [
      {
        ...mix,
        weights: mix.weights.map((holding) => ({ ...holding, weight: '50' })),
      },
    ]
    const result = evaluateMixes(draft)
    expect(result.errors).toEqual([])
    expect(result.summary.rows[0]?.cells[3]).toBe('$0.01')
  })

  it('rejects incomplete assumptions, invalid weights and unsupported currencies without partial results', () => {
    const draft = exampleResearch()
    const first = draft.assets[0]
    if (!first) throw new Error('Missing fixture asset.')
    first.priceGrowth = ''
    const result = evaluateMixes(draft)
    expect(result.errors.join(' ')).toContain('price-growth assumption')
    expect(result.summary.rows).toEqual([])
    expect(result.chart.series).toEqual([])
    first.priceGrowth = '5'
    first.currency = 'EUR'
    expect(evaluateMixes(draft).errors.join(' ')).toContain('USD')
    expect(evaluateMixes(newResearch()).errors.join(' ')).toContain(
      'at least one',
    )
  })
})
