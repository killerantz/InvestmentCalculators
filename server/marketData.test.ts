import { createServer } from 'node:http'
import { describe, expect, it, vi } from 'vitest'
import { createMarketData, marketMiddleware } from './marketData'

const config = {
  fmp: { key: 'synthetic-fmp-secret', minuteLimit: 5, dailyLimit: 250 },
  twelve: { key: 'synthetic-twelve-secret', minuteLimit: 8, dailyLimit: 800 },
}
const request = {
  provider: 'twelve' as const,
  symbol: 'SYNTH',
  exchange: 'NASDAQ',
}
const quote = {
  symbol: 'SYNTH',
  exchange: 'NASDAQ',
  currency: 'USD',
  name: 'Synthetic company',
  close: '125.50',
  datetime: '2026-12-15 16:00:00',
}

describe('market-data provider adapters', () => {
  it('rejects missing or malformed symbols before using provider credits and rejects unknown listings', async () => {
    const fetcher = vi.fn<typeof fetch>(async () => Response.json([]))
    const service = createMarketData({ ...config, fetcher })
    for (const symbol of ['', ' ', 'AAPL MSFT', 'AAPL,MSFT', '?', 'aapl']) {
      expect(await service.snapshot({ ...request, symbol })).toMatchObject({
        ok: false,
        status: 400,
      })
    }
    expect(fetcher).not.toHaveBeenCalled()
    const result = await service.snapshot({
      ...request,
      provider: 'fmp',
      symbol: 'UNKNOWN',
    })
    expect(result).toMatchObject({
      ok: false,
      error: expect.stringContaining('no matching asset'),
    })
    expect(fetcher).toHaveBeenCalledTimes(1)
  })

  it('maps explicit ETF classification but leaves unsupported fund subtypes for manual review', async () => {
    const fetcher = vi.fn<typeof fetch>(async (input) =>
      Response.json(
        new URL(String(input)).pathname === '/stable/profile'
          ? [{ ...quote, price: 100, isEtf: true, isFund: true }]
          : [],
      ),
    )
    const result = await createMarketData({ ...config, fetcher }).snapshot({
      ...request,
      provider: 'fmp',
    })
    if (!result.ok) throw new Error(result.error)
    expect(result.value.observations.kind?.value).toBe('etf')
    fetcher.mockImplementation(async (input) =>
      Response.json(
        new URL(String(input)).pathname === '/stable/profile'
          ? [{ ...quote, price: 100, isEtf: false, isFund: true }]
          : [],
      ),
    )
    const fund = await createMarketData({ ...config, fetcher }).snapshot({
      ...request,
      provider: 'fmp',
    })
    if (!fund.ok) throw new Error(fund.error)
    expect(fund.value.observations.kind).toBeUndefined()
    expect(fund.value.warnings.join(' ')).toContain(
      'Verify Security type manually',
    )
  })

  it('accepts small numeric prices without leaving scientific notation in editable fields', async () => {
    const fetcher = vi.fn<typeof fetch>(async () =>
      Response.json({ ...quote, close: '1e-7' }),
    )
    const result = await createMarketData({ ...config, fetcher }).snapshot(
      request,
    )
    if (!result.ok) throw new Error(result.error)
    expect(result.value.observations.price?.value).toBe('0.0000001')
  })

  it('rejects oversized provider responses before caching or returning them', async () => {
    const fetcher = vi.fn<typeof fetch>(
      async () => new Response(' '.repeat(1024 * 1024 + 1)),
    )
    const result = await createMarketData({ ...config, fetcher }).snapshot(
      request,
    )
    expect(result).toMatchObject({
      ok: false,
      status: 502,
      error: expect.stringContaining('oversized'),
    })
  })
  it('caches and coalesces quotes without changing their original retrieval timestamp', async () => {
    let time = Date.UTC(2026, 11, 15, 20)
    const fetcher = vi.fn<typeof fetch>(async () => Response.json(quote))
    const service = createMarketData({ ...config, fetcher, now: () => time })
    const [first, concurrent] = await Promise.all([
      service.snapshot(request),
      service.snapshot(request),
    ])
    expect(first.ok && concurrent.ok).toBe(true)
    expect(fetcher).toHaveBeenCalledTimes(1)
    time += 60000
    const cached = await service.snapshot(request)
    if (!first.ok || !cached.ok) throw new Error('Expected quote results.')
    expect(cached.value.cached).toBe(true)
    expect(cached.value.observations.price).toEqual(
      first.value.observations.price,
    )
    expect(cached.value.observations.price?.value).toBe('125.5')
    expect(cached.value.observations.price?.asOf).toBe(quote.datetime)
    expect(JSON.stringify(cached)).not.toContain('synthetic-twelve-secret')
    expect(
      service.status().providers.find((provider) => provider.id === 'twelve')
        ?.dailyUsed,
    ).toBe(1)
    time += 15 * 60000
    await service.snapshot(request)
    expect(fetcher).toHaveBeenCalledTimes(2)
  })

  it('normalizes FMP TTM metrics, percentage yield, zero EPS and unknown reporting dates', async () => {
    const fetcher = vi.fn<typeof fetch>(async (input) => {
      const url = new URL(String(input))
      expect(url.hostname).toBe('financialmodelingprep.com')
      return Response.json(
        url.pathname === '/stable/profile'
          ? [
              {
                symbol: 'SYNTH',
                exchange: 'NASDAQ',
                currency: 'USD',
                companyName: 'Synthetic',
                price: 100,
                beta: 1.2,
                country: 'US',
                sector: 'Industrials',
                isEtf: false,
                isFund: false,
              },
            ]
          : [
              {
                symbol: 'SYNTH',
                priceToEarningsRatioTTM: 18,
                netIncomePerShareTTM: 0,
                dividendYieldTTM: 0.025,
              },
            ],
      )
    })
    const result = await createMarketData({ ...config, fetcher }).snapshot({
      ...request,
      provider: 'fmp',
    })
    if (!result.ok) throw new Error(result.error)
    expect(fetcher).toHaveBeenCalledTimes(2)
    expect(result.value.observations.yield?.value).toBe('2.5')
    expect(result.value.observations.eps?.value).toBe('0')
    expect(result.value.observations.pe?.asOf).toBe('')
    expect(result.value.observations.beta?.definition).toContain('not supplied')
    expect(result.value.observations.kind?.value).toBe('stock')
  })

  it('shows entitlement failures as partial refresh warnings without leaking provider responses', async () => {
    const fetcher = vi.fn<typeof fetch>(async (input) =>
      new URL(String(input)).pathname === '/stable/profile'
        ? Response.json([{ ...quote, price: 100 }])
        : Response.json({
            'Error Message': 'apikey=synthetic-fmp-secret is not subscribed',
          }),
    )
    const result = await createMarketData({ ...config, fetcher }).snapshot({
      ...request,
      provider: 'fmp',
    })
    if (!result.ok) throw new Error(result.error)
    expect(result.value.observations.price?.value).toBe('100')
    expect(result.value.observations.pe).toBeUndefined()
    expect(result.value.warnings.join(' ')).toContain('plan access')
    expect(JSON.stringify(result)).not.toContain('synthetic-fmp-secret')
  })

  it('enforces rolling minute and UTC daily caps before sending requests', async () => {
    let time = Date.UTC(2026, 11, 15, 20)
    const fetcher = vi.fn<typeof fetch>(async (input) =>
      Response.json({
        ...quote,
        symbol: new URL(String(input)).searchParams.get('symbol'),
      }),
    )
    const service = createMarketData({
      ...config,
      twelve: { ...config.twelve, minuteLimit: 1, dailyLimit: 2 },
      fetcher,
      now: () => time,
    })
    expect((await service.snapshot(request)).ok).toBe(true)
    expect(
      await service.snapshot({ ...request, symbol: 'OTHER' }),
    ).toMatchObject({ ok: false, status: 429 })
    expect(fetcher).toHaveBeenCalledTimes(1)
    time += 61000
    expect((await service.snapshot({ ...request, symbol: 'OTHER' })).ok).toBe(
      true,
    )
    time += 61000
    expect(
      await service.snapshot({ ...request, symbol: 'THIRD' }),
    ).toMatchObject({ ok: false, status: 429 })
    expect(fetcher).toHaveBeenCalledTimes(2)
    time = Date.UTC(2026, 11, 16, 1)
    expect((await service.snapshot({ ...request, symbol: 'THIRD' })).ok).toBe(
      true,
    )
  })

  it('rejects missing keys, mismatched identities and unsafe or unavailable provider responses', async () => {
    const fetcher = vi.fn<typeof fetch>(async () => Response.json(quote))
    const missing = createMarketData({
      ...config,
      twelve: { ...config.twelve, key: '' },
      fetcher,
    })
    expect(await missing.snapshot(request)).toMatchObject({
      ok: false,
      status: 503,
    })
    expect(fetcher).not.toHaveBeenCalled()
    const service = createMarketData({ ...config, fetcher })
    expect(
      await service.snapshot({ ...request, exchange: 'NYSE' }),
    ).toMatchObject({ ok: false, status: 422 })
    expect(
      await service.snapshot({ ...request, symbol: 'OTHER' }),
    ).toMatchObject({ ok: false, status: 502 })
    fetcher.mockImplementation(async () => {
      throw new Error('private credential URL synthetic-twelve-secret')
    })
    const failed = await service.snapshot({ ...request, symbol: 'NEW' })
    expect(failed).toMatchObject({ ok: false, status: 502 })
    expect(JSON.stringify(failed)).not.toContain('synthetic-twelve-secret')
    fetcher.mockImplementation(async () =>
      Response.json({ status: 'error', code: 429, message: 'secret' }),
    )
    expect(
      await service.snapshot({ ...request, symbol: 'LIMITED' }),
    ).toMatchObject({ ok: false, status: 429 })
  })
})

describe('local-only research API', () => {
  it('accepts same-origin identifiers only and never exposes server credentials', async () => {
    const fetcher = vi.fn<typeof fetch>(async () => Response.json(quote))
    const service = createMarketData({ ...config, fetcher })
    const middleware = marketMiddleware(service)
    const server = createServer((req, res) =>
      middleware(req, res, () => {
        res.writeHead(404)
        res.end()
      }),
    )
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
    const address = server.address()
    if (!address || typeof address === 'string')
      throw new Error('No validation server address.')
    const base = `http://127.0.0.1:${address.port}`
    const headers = {
      'X-Research-Request': '1',
      'Content-Type': 'application/json',
      Origin: base,
    }
    try {
      expect((await fetch(`${base}/api/research/status`)).status).toBe(403)
      const status = await fetch(`${base}/api/research/status`, { headers })
      expect(status.headers.get('cache-control')).toBe('no-store')
      expect(await status.text()).not.toContain('synthetic-')
      expect(
        (
          await fetch(`${base}/api/research/snapshot`, {
            method: 'POST',
            headers: { ...headers, Origin: 'https://unrelated.example' },
            body: JSON.stringify(request),
          })
        ).status,
      ).toBe(403)
      expect(
        (
          await fetch(`${base}/api/research/snapshot`, {
            method: 'POST',
            headers,
            body: JSON.stringify({
              ...request,
              url: 'https://unrelated.example',
            }),
          })
        ).status,
      ).toBe(400)
      expect(fetcher).not.toHaveBeenCalled()
      const response = await fetch(`${base}/api/research/snapshot`, {
        method: 'POST',
        headers,
        body: JSON.stringify(request),
      })
      expect(response.status).toBe(200)
      expect(await response.text()).not.toContain('synthetic-twelve-secret')
      expect(fetcher).toHaveBeenCalledTimes(1)
    } finally {
      server.closeAllConnections()
      await new Promise<void>((resolve) => server.close(() => resolve()))
    }
  })
})
