import type { IncomingMessage, ServerResponse } from 'node:http'
import { Buffer } from 'node:buffer'
import { isMarketSymbol, isRecord } from '../src/shared/marketData.ts'
import type {
  MarketField,
  MarketObservations,
  MarketProvider,
  MarketSnapshot,
  MarketStatus,
} from '../src/shared/marketData.ts'

type Settings = { key: string; minuteLimit: number; dailyLimit: number }
type Options = {
  fmp: Settings
  twelve: Settings
  fetcher?: typeof fetch
  now?: () => number
}
type Failure = { ok: false; status: number; error: string }
type Result<T> =
  { ok: true; value: T; cached: boolean; retrievedAt: string } | Failure
type Request = { provider: MarketProvider; symbol: string; exchange: string }

const providerName = (id: MarketProvider) =>
  id === 'fmp' ? 'FMP' : 'Twelve Data'
const failure = (status: number, error: string): Failure => ({
  ok: false,
  status,
  error,
})

export function createMarketData(options: Options) {
  const fetcher = options.fetcher ?? fetch
  const now = options.now ?? Date.now
  const usage = {
    fmp: { day: '', daily: 0, times: [] as number[] },
    twelve: { day: '', daily: 0, times: [] as number[] },
  }
  const cache = new Map<
    string,
    { expires: number; data: unknown; retrievedAt: string }
  >()
  const pending = new Map<string, Promise<Result<unknown>>>()
  function budget(id: MarketProvider) {
    const current = usage[id]
    const day = new Date(now()).toISOString().slice(0, 10)
    if (day !== current.day) {
      current.day = day
      current.daily = 0
    }
    current.times = current.times.filter((time) => time > now() - 60000)
    return current
  }
  function status(): MarketStatus {
    return {
      providers: (['fmp', 'twelve'] as const).map((id) => {
        const current = budget(id)
        return {
          id,
          configured: !!options[id].key,
          dailyUsed: current.daily,
          dailyLimit: options[id].dailyLimit,
          minuteUsed: current.times.length,
          minuteLimit: options[id].minuteLimit,
        }
      }),
    }
  }
  async function retrieve(
    id: MarketProvider,
    path: string,
    request: Request,
    ttl: number,
  ): Promise<Result<unknown>> {
    const key = `${id}:${path}:${request.symbol}:${request.exchange}`
    const saved = cache.get(key)
    if (saved && saved.expires > now())
      return {
        ok: true,
        value: saved.data,
        cached: true,
        retrievedAt: saved.retrievedAt,
      }
    const running = pending.get(key)
    if (running) return running
    const config = options[id]
    if (!config.key)
      return failure(
        503,
        `${providerName(id)} is not configured in the local server environment.`,
      )
    const current = budget(id)
    if (
      current.daily >= config.dailyLimit ||
      current.times.length >= config.minuteLimit
    )
      return failure(
        429,
        `${providerName(id)} local request budget reached. Wait for the minute window or UTC day reset; no request was sent.`,
      )
    current.daily++
    current.times.push(now())
    const run = async (): Promise<Result<unknown>> => {
      const url = new URL(
        path,
        id === 'fmp'
          ? 'https://financialmodelingprep.com'
          : 'https://api.twelvedata.com',
      )
      url.searchParams.set('symbol', request.symbol)
      url.searchParams.set('apikey', config.key)
      if (id === 'twelve' && request.exchange)
        url.searchParams.set('exchange', request.exchange)
      try {
        const response = await fetcher(url, {
          signal: AbortSignal.timeout(15000),
          redirect: 'error',
        })
        if (!response.ok)
          return failure(
            response.status === 429 ? 429 : 502,
            `${providerName(id)} returned HTTP ${response.status}. Check key permissions, endpoint entitlement and provider quota. Existing data is unchanged.`,
          )
        const reader = response.body?.getReader()
        if (!reader)
          return failure(502, `${providerName(id)} returned an empty response.`)
        const chunks: Uint8Array[] = []
        let size = 0
        while (true) {
          const part = await reader.read()
          if (part.done) break
          size += part.value.byteLength
          if (size > 1024 * 1024) {
            await reader.cancel()
            return failure(
              502,
              `${providerName(id)} returned an oversized response.`,
            )
          }
          chunks.push(part.value)
        }
        const raw = Buffer.concat(chunks).toString('utf8')
        let data: unknown
        try {
          data = JSON.parse(raw)
        } catch (error) {
          if (!(error instanceof SyntaxError)) throw error
          return failure(502, `${providerName(id)} returned invalid JSON.`)
        }
        if (
          isRecord(data) &&
          (data.status === 'error' ||
            'Error Message' in data ||
            'error' in data ||
            'message' in data)
        )
          return failure(
            data.code === 429 ? 429 : 502,
            `${providerName(id)} rejected this request. Check the symbol, exchange, API key, plan access and quota. No raw provider error is displayed.`,
          )
        if (cache.size >= 500) {
          const first = cache.keys().next().value
          if (first) cache.delete(first)
        }
        const retrievedAt = new Date(now()).toISOString()
        cache.set(key, { expires: now() + ttl, data, retrievedAt })
        return { ok: true, value: data, cached: false, retrievedAt }
      } catch {
        // Transport errors may contain credential-bearing URLs. Return only a fixed diagnostic.
        return failure(
          502,
          `${providerName(id)} could not be reached within the request timeout. No automatic retry was made.`,
        )
      }
    }
    const promise = run()
    pending.set(key, promise)
    try {
      return await promise
    } finally {
      pending.delete(key)
    }
  }
  async function snapshot(request: Request): Promise<Result<MarketSnapshot>> {
    if (!isMarketSymbol(request.symbol))
      return failure(
        400,
        'Enter a single valid uppercase asset symbol before looking up an asset.',
      )
    const id = request.provider
    const primary = await retrieve(
      id,
      id === 'fmp' ? '/stable/profile' : '/quote',
      request,
      15 * 60000,
    )
    if (!primary.ok) return primary
    const row: unknown =
      id === 'fmp' && Array.isArray(primary.value)
        ? primary.value[0]
        : primary.value
    if (
      !isRecord(row) ||
      typeof row.symbol !== 'string' ||
      row.symbol.toUpperCase() !== request.symbol
    )
      return failure(
        502,
        `${providerName(id)} returned no matching asset. Verify the provider-specific symbol.`,
      )
    const exchange = typeof row.exchange === 'string' ? row.exchange : ''
    if (request.exchange && request.exchange !== exchange.toUpperCase())
      return failure(
        422,
        "The returned exchange does not match. Enter this provider's exchange code or use its unambiguous symbol.",
      )
    const observations: MarketObservations = {}
    const warnings: string[] = []
    const retrievedAt = primary.retrievedAt
    function text(
      field: MarketField,
      value: unknown,
      source: string,
      definition: string,
      asOf = '',
    ) {
      if (typeof value !== 'string' || !value.trim() || value.length > 1000)
        return
      observations[field] = {
        value: value.trim(),
        source,
        definition,
        asOf,
        retrievedAt,
      }
    }
    function number(
      field: MarketField,
      value: unknown,
      source: string,
      definition: string,
      factor = 1,
      asOf = '',
    ) {
      if (
        (typeof value !== 'number' && typeof value !== 'string') ||
        value === '' ||
        !/^-?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?$/.test(String(value))
      )
        return
      const numeric = Number(value) * factor
      if (
        !Number.isFinite(numeric) ||
        (['price', 'pe', 'yield'].includes(field) && numeric < 0)
      )
        return
      text(
        field,
        numeric.toLocaleString('en-US', {
          useGrouping: false,
          maximumSignificantDigits: 21,
        }),
        source,
        definition,
        asOf,
      )
    }
    const source = id === 'fmp' ? 'FMP /stable/profile' : 'Twelve Data /quote'
    const asOf =
      id === 'twelve' &&
      typeof row.datetime === 'string' &&
      /^(?!0000)\d{4}-\d{2}-\d{2}/.test(row.datetime)
        ? row.datetime
        : ''
    text(
      'name',
      id === 'fmp' ? row.companyName : row.name,
      source,
      'Provider instrument name',
    )
    text('exchange', exchange, source, 'Provider exchange code')
    text('currency', row.currency, source, 'Quote currency; no FX conversion')
    number(
      'price',
      id === 'fmp' ? row.price : row.close,
      source,
      'Provider last/close price, not guaranteed real time; timestamp is provider-local when supplied',
      1,
      asOf,
    )
    let cached = primary.cached
    if (id === 'fmp') {
      if (row.isEtf === true)
        text(
          'kind',
          'etf',
          source,
          'FMP explicitly identifies this instrument as an ETF; payout tax treatment is not inferred',
        )
      else if (row.isEtf === false && row.isFund === false)
        text(
          'kind',
          'stock',
          source,
          'FMP company profile identifies a non-fund, non-ETF instrument',
        )
      else if (row.isFund === true)
        warnings.push(
          'FMP identifies a fund but not its supported security subtype. Verify Security type manually; it was not refreshed.',
        )
      text('sector', row.sector, source, 'Provider sector classification')
      text(
        'region',
        row.country,
        source,
        'Company country, not fund look-through exposure',
      )
      number(
        'beta',
        row.beta,
        source,
        'Provider beta; benchmark and measurement period not supplied by this endpoint',
      )
      const ratios = await retrieve(
        id,
        '/stable/ratios-ttm',
        request,
        24 * 60 * 60000,
      )
      if (!ratios.ok) warnings.push(ratios.error)
      else {
        cached = cached && ratios.cached
        const ratio: unknown = Array.isArray(ratios.value)
          ? ratios.value[0]
          : undefined
        if (!isRecord(ratio) || ratio.symbol !== request.symbol)
          warnings.push(
            'FMP returned no matching TTM ratios. Fundamentals were not refreshed.',
          )
        else {
          number(
            'pe',
            ratio.priceToEarningsRatioTTM,
            'FMP /stable/ratios-ttm',
            'Trailing twelve-month P/E; reporting period not supplied',
          )
          number(
            'eps',
            ratio.netIncomePerShareTTM,
            'FMP /stable/ratios-ttm',
            'Trailing twelve-month net income per share; reporting period not supplied',
          )
          number(
            'yield',
            ratio.dividendYieldTTM,
            'FMP /stable/ratios-ttm',
            'Trailing twelve-month dividend yield (%), converted from provider fraction',
            100,
          )
          for (const field of ['pe', 'eps', 'yield'] as const) {
            const observation = observations[field]
            if (observation) observation.retrievedAt = ratios.retrievedAt
          }
        }
      }
    } else
      warnings.push(
        'Twelve Data Basic refreshes quotes only. Fundamentals, fund metrics and ratings may need other entitlements; use FMP or manual research.',
      )
    if (!observations.price)
      return failure(
        502,
        `${providerName(id)} did not return a valid price. Nothing was refreshed.`,
      )
    if (!observations.currency)
      return failure(
        502,
        `${providerName(id)} did not identify the quote currency. Nothing was refreshed.`,
      )
    warnings.push(
      'Historical total returns were not refreshed: price-only series must not replace the total-return index. Notes and forward assumptions are never fetched.',
    )
    return {
      ok: true,
      cached,
      retrievedAt,
      value: {
        provider: id,
        symbol: request.symbol,
        exchange,
        observations,
        warnings,
        cached,
      },
    }
  }
  return { status, snapshot }
}

function isLocalRequest(req: IncomingMessage): boolean {
  const address = req.socket.remoteAddress
  if (!address || !['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(address))
    return false
  const host = req.headers.host ?? ''
  if (!/^(?:127\.0\.0\.1|localhost|\[::1\])(?::\d+)?$/.test(host)) return false
  if (req.headers['x-research-request'] !== '1') return false
  if (
    req.headers['sec-fetch-site'] &&
    req.headers['sec-fetch-site'] !== 'same-origin'
  )
    return false
  return !req.headers.origin || req.headers.origin === `http://${host}`
}

export function marketMiddleware(service: ReturnType<typeof createMarketData>) {
  return (req: IncomingMessage, res: ServerResponse, next: () => void) => {
    const path = req.url?.split('?')[0]
    if (!path?.startsWith('/api/research/')) {
      next()
      return
    }
    function send(status: number, value: unknown) {
      res.writeHead(status, {
        'Content-Type': 'application/json',
        'Cache-Control': 'no-store',
        'X-Content-Type-Options': 'nosniff',
      })
      res.end(JSON.stringify(value))
    }
    if (!isLocalRequest(req)) {
      send(403, {
        error:
          'Research refresh accepts only same-origin requests on a loopback host.',
      })
      return
    }
    if (path === '/api/research/status' && req.method === 'GET') {
      send(200, service.status())
      return
    }
    if (path !== '/api/research/snapshot' || req.method !== 'POST') {
      send(404, { error: 'Unknown research API operation.' })
      return
    }
    if (req.headers['content-type'] !== 'application/json') {
      send(415, { error: 'Use application/json.' })
      return
    }
    const run = async () => {
      const chunks: Buffer[] = []
      let size = 0
      for await (const chunk of req) {
        const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk)
        size += buffer.byteLength
        if (size <= 1024) chunks.push(buffer)
      }
      if (size > 1024) {
        send(413, { error: 'Research requests must not exceed 1 KiB.' })
        return
      }
      let body: unknown
      try {
        body = JSON.parse(Buffer.concat(chunks).toString('utf8'))
      } catch {
        send(400, { error: 'Invalid request JSON.' })
        return
      }
      if (
        !isRecord(body) ||
        Object.keys(body).length !== 3 ||
        (body.provider !== 'fmp' && body.provider !== 'twelve') ||
        !isMarketSymbol(body.symbol) ||
        typeof body.exchange !== 'string' ||
        !/^[A-Z0-9 ._-]{0,80}$/.test(body.exchange)
      ) {
        send(400, {
          error:
            'Provide only a provider, a single uppercase symbol and an optional exchange code.',
        })
        return
      }
      const result = await service.snapshot({
        provider: body.provider,
        symbol: body.symbol,
        exchange: body.exchange,
      })
      if (!result.ok) send(result.status, { error: result.error })
      else send(200, result.value)
    }
    void run().catch(() => {
      if (!res.headersSent)
        send(500, {
          error:
            'The local research request failed. Existing asset data is unchanged.',
        })
    })
  }
}
