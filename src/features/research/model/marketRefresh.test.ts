import { describe, expect, it, vi } from 'vitest'
import { marketFields, type MarketSnapshot } from '../../../shared/marketData'
import { exampleResearch } from './library'
import { applySnapshot, fetchSnapshot } from './marketRefresh'
import { parseLibrary, serializeLibrary } from './libraryFile'

const snapshot: MarketSnapshot = {
  provider: 'fmp',
  symbol: 'EXAMPLE-E',
  exchange: 'NASDAQ',
  cached: false,
  observations: {
    price: {
      value: '150',
      source: 'FMP /stable/profile',
      asOf: '',
      retrievedAt: '2026-12-15T20:00:00.000Z',
      definition: 'Last provider price',
    },
    beta: {
      value: '1.2',
      source: 'FMP /stable/profile',
      asOf: '',
      retrievedAt: '2026-12-15T20:00:00.000Z',
      definition: 'Provider beta; benchmark/period not supplied',
    },
    currency: {
      value: 'USD',
      source: 'FMP /stable/profile',
      asOf: '',
      retrievedAt: '2026-12-15T20:00:00.000Z',
      definition: 'Quote currency',
    },
  },
  warnings: [],
}
describe('reviewed provider refresh', () => {
  it('does not send requests without a single valid symbol and normalizes valid identifiers', async () => {
    const fetcher = vi.fn<typeof fetch>(async () => Response.json(snapshot))
    vi.stubGlobal('fetch', fetcher)
    try {
      const asset = exampleResearch().assets[0]
      if (!asset) throw new Error('Missing fixture.')
      for (const symbol of ['', ' ', 'AAPL MSFT', 'AAPL,MSFT']) {
        expect((await fetchSnapshot('fmp', { ...asset, symbol })).ok).toBe(
          false,
        )
      }
      expect(fetcher).not.toHaveBeenCalled()
      expect(
        (
          await fetchSnapshot('fmp', {
            ...asset,
            symbol: ' example-e ',
            exchange: ' nasdaq ',
          })
        ).ok,
      ).toBe(true)
      expect(fetcher).toHaveBeenCalledWith(
        '/api/research/snapshot',
        expect.objectContaining({
          body: JSON.stringify({
            provider: 'fmp',
            symbol: 'EXAMPLE-E',
            exchange: 'NASDAQ',
          }),
        }),
      )
    } finally {
      vi.unstubAllGlobals()
    }
  })

  it('fills all returned form fields, retains their provenance and leaves assumptions and notes alone', () => {
    const draft = exampleResearch()
    const asset = draft.assets[0]
    const observation = snapshot.observations.price
    if (!asset || !observation) throw new Error('Missing fixture.')
    asset.kind = 'stock'
    asset.governance = 'Independent research'
    const full: MarketSnapshot = {
      ...snapshot,
      observations: {
        ...snapshot.observations,
        name: { ...observation, value: 'Provider fund name' },
        kind: { ...observation, value: 'etf' },
        exchange: { ...observation, value: 'NASDAQ' },
        sector: { ...observation, value: 'Equities' },
        region: { ...observation, value: 'US' },
        pe: { ...observation, value: '20' },
        eps: { ...observation, value: '7.5' },
        yield: {
          ...observation,
          value: '2',
          definition: 'Trailing dividend yield (%)',
        },
      },
    }
    const result = applySnapshot(draft, structuredClone(asset), full, [
      ...marketFields,
    ])
    if (!result.ok) throw new Error(result.error)
    expect(result.value.assets[0]).toMatchObject({
      name: 'Provider fund name',
      kind: 'etf',
      exchange: 'NASDAQ',
      currency: 'USD',
      sector: 'Equities',
      region: 'US',
      price: '150',
      pe: '20',
      eps: '7.5',
      yield: '2',
      yieldBasis: 'Trailing dividend yield (%)',
      beta: '1.2',
      governance: 'Independent research',
      priceGrowth: '5',
      distributionYield: '2',
      qualifiedShare: '100',
      payoutType: 'stock',
      history: asset.history,
      source: asset.source,
      asOf: asset.asOf,
      marketData: full.observations,
    })
    const saved = serializeLibrary(result.value)
    if (!saved.ok) throw new Error(saved.error)
    expect(parseLibrary(saved.value)).toEqual(result)
    asset.kind = 'bond'
    expect(
      applySnapshot(draft, { ...asset, kind: 'stock' }, full, ['kind']).ok,
    ).toBe(false)
  })

  it('updates only selected observations and preserves research and future assumptions', () => {
    const draft = exampleResearch()
    const base = draft.assets[0]
    if (!base) throw new Error('Missing fixture.')
    base.pe = '22'
    base.governance = 'Research note'
    base.betaBasis = 'Old benchmark'
    const result = applySnapshot(draft, structuredClone(base), snapshot, [
      'price',
      'beta',
    ])
    if (!result.ok) throw new Error(result.error)
    expect(draft.assets[0]?.price).toBe('')
    expect(result.value.assets[0]).toMatchObject({
      price: '150',
      beta: '1.2',
      betaBasis: snapshot.observations.beta?.definition,
      pe: '22',
      governance: 'Research note',
      priceGrowth: '5',
      history: base.history,
      source: base.source,
      asOf: base.asOf,
    })
    const saved = serializeLibrary(result.value)
    if (!saved.ok) throw new Error(saved.error)
    expect(JSON.parse(saved.value).version).toBe(2)
    expect(parseLibrary(saved.value)).toEqual(result)
    const v1 = JSON.stringify({
      format: 'investment-calculators-asset-library',
      version: 1,
      library: draft,
    })
    expect(parseLibrary(v1)).toEqual({ ok: true, value: draft })
  })

  it('rejects stale selected fields, changed identities, removed assets and currency mismatches', () => {
    const draft = exampleResearch()
    const base = structuredClone(draft.assets[0])
    const asset = draft.assets[0]
    if (!base || !asset) throw new Error('Missing fixture.')
    asset.price = 'manual edit'
    expect(applySnapshot(draft, base, snapshot, ['price']).ok).toBe(false)
    asset.price = base.price
    asset.symbol = 'OTHER'
    expect(applySnapshot(draft, base, snapshot, ['price']).ok).toBe(false)
    asset.symbol = base.symbol
    asset.currency = 'EUR'
    expect(
      applySnapshot(draft, structuredClone(asset), snapshot, ['price']).ok,
    ).toBe(false)
    expect(
      applySnapshot(draft, structuredClone(asset), snapshot, [
        'price',
        'currency',
      ]).ok,
    ).toBe(true)
    asset.eps = '10'
    expect(
      applySnapshot(draft, structuredClone(asset), snapshot, [
        'price',
        'currency',
      ]).ok,
    ).toBe(false)
    draft.assets = []
    expect(applySnapshot(draft, base, snapshot, ['price']).ok).toBe(false)
  })

  it('does not erase absent metrics, apply unselected fields, or lose concurrent research notes', () => {
    const draft = exampleResearch()
    const asset = draft.assets[0]
    if (!asset) throw new Error('Missing fixture.')
    const base = structuredClone(asset)
    asset.governance = 'New note written while fetching'
    const result = applySnapshot(draft, base, snapshot, ['price'])
    if (!result.ok) throw new Error(result.error)
    expect(result.value.assets[0]?.governance).toBe(asset.governance)
    expect(result.value.assets[0]?.beta).toBe('')
    expect(applySnapshot(draft, base, snapshot, []).ok).toBe(false)
  })
})
