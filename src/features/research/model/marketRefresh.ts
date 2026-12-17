import {
  isMarketSnapshot,
  isMarketSymbol,
  isMarketStatus,
  isRecord,
  marketFields,
  type MarketField,
  type MarketProvider,
  type MarketSnapshot,
} from '../../../shared/marketData'
import type { AssetDraft, ResearchDraft } from './library'

type Result<T> = { ok: true; value: T } | { ok: false; error: string }
async function localRequest<T>(
  path: string,
  validate: (value: unknown) => value is T,
  body?: unknown,
): Promise<Result<T>> {
  let response: Response
  try {
    response = await fetch(path, {
      method: body === undefined ? 'GET' : 'POST',
      headers: {
        'X-Research-Request': '1',
        ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
      },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      signal: AbortSignal.timeout(35000),
      mode: 'same-origin',
    })
  } catch {
    return {
      ok: false,
      error:
        'Local refresh is unavailable or timed out. Start npm run dev or npm run preview on localhost. No asset data was changed.',
    }
  }
  let value: unknown
  try {
    value = await response.json()
  } catch {
    return {
      ok: false,
      error:
        'The local research API is unavailable. Static hosting does not include this local-only backend.',
    }
  }
  if (!response.ok)
    return {
      ok: false,
      error:
        isRecord(value) &&
        typeof value.error === 'string' &&
        value.error.length <= 1000
          ? value.error
          : `Local refresh failed (HTTP ${response.status}). No asset data was changed.`,
    }
  return validate(value)
    ? { ok: true, value }
    : {
        ok: false,
        error:
          'The local research API returned an unsupported response. No asset data was changed.',
      }
}
export const fetchProviderStatus = () =>
  localRequest('/api/research/status', isMarketStatus)
export async function fetchSnapshot(
  provider: MarketProvider,
  asset: AssetDraft,
): Promise<Result<MarketSnapshot>> {
  const symbol = asset.symbol.trim().toUpperCase()
  if (!isMarketSymbol(symbol))
    return {
      ok: false,
      error:
        'Enter a single valid provider-specific symbol before looking up an asset.',
    }
  return localRequest('/api/research/snapshot', isMarketSnapshot, {
    provider,
    symbol,
    exchange: asset.exchange.trim().toUpperCase(),
  })
}

export function applySnapshot(
  draft: ResearchDraft,
  base: AssetDraft,
  snapshot: MarketSnapshot,
  fields: readonly MarketField[],
): Result<ResearchDraft> {
  const current = draft.assets.find((asset) => asset.id === base.id)
  if (
    !current ||
    current.symbol.trim().toUpperCase() !== snapshot.symbol ||
    current.symbol !== base.symbol ||
    current.exchange !== base.exchange ||
    current.currency !== base.currency
  )
    return {
      ok: false,
      error:
        'The asset identity changed or was removed. Discard this preview and refresh again.',
    }
  const chosen = [...new Set(fields)]
  if (!chosen.length)
    return { ok: false, error: 'Select at least one returned field to apply.' }
  for (const field of chosen) {
    const observation = snapshot.observations[field]
    if (
      !marketFields.includes(field) ||
      !observation ||
      current[field] !== base[field]
    )
      return {
        ok: false,
        error:
          'A selected field changed while the preview was open. Discard it and refresh again; nothing was overwritten.',
      }
    if (
      (field === 'beta' && current.betaBasis !== base.betaBasis) ||
      (field === 'yield' && current.yieldBasis !== base.yieldBasis)
    )
      return {
        ok: false,
        error:
          'A metric definition changed while the preview was open. Discard it and refresh again.',
      }
  }
  const returnedCurrency = snapshot.observations.currency?.value
  const currencyChanges =
    returnedCurrency &&
    current.currency.trim().toUpperCase() !==
      returnedCurrency.trim().toUpperCase()
  if (
    currencyChanges &&
    chosen.includes('currency') &&
    ((current.price.trim() && !chosen.includes('price')) ||
      (current.eps.trim() && !chosen.includes('eps')))
  )
    return {
      ok: false,
      error:
        'Changing currency would mislabel an existing price or EPS. Include its replacement or clear the old monetary observation first; no FX conversion is performed.',
    }
  if (
    (chosen.includes('price') || chosen.includes('eps')) &&
    currencyChanges &&
    !chosen.includes('currency')
  )
    return {
      ok: false,
      error:
        'The quote currency differs. Include the returned currency with monetary observations, or leave them unchanged.',
    }
  const next = structuredClone(draft)
  const asset = next.assets.find((item) => item.id === base.id)
  if (!asset) throw new Error('Validated refresh target is missing.')
  asset.marketData ??= {}
  for (const field of chosen) {
    const observation = snapshot.observations[field]
    if (!observation)
      throw new Error('Selected refresh observation is missing.')
    asset[field] = observation.value
    asset.marketData[field] = structuredClone(observation)
    if (field === 'beta') asset.betaBasis = observation.definition
    if (field === 'yield') asset.yieldBasis = observation.definition
  }
  return { ok: true, value: next }
}
