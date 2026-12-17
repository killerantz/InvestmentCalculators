import {
  assetFields,
  type AssetDraft,
  type MixDraft,
  type ResearchDraft,
} from './library'
import { isMarketObservations } from '../../../shared/marketData'

type Result<T> = { ok: true; value: T } | { ok: false; error: string }
const format = 'investment-calculators-asset-library'
export const maximumLibraryBytes = 2 * 1024 * 1024
const malformed =
  'Unsupported library format, version, fields, IDs or asset references. Nothing was changed.'
const tooLarge = 'Library files must be no larger than 2 MiB.'

function record(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}
function strings(value: unknown, keys: readonly string[]): boolean {
  return (
    record(value) &&
    Object.keys(value).length === keys.length &&
    keys.every(
      (key) => typeof value[key] === 'string' && value[key].length <= 100000,
    )
  )
}
function uniqueIds(items: readonly { id: string }[]): boolean {
  return (
    items.every((item) => item.id.trim().length > 0) &&
    new Set(items.map((item) => item.id)).size === items.length
  )
}
function isAsset(value: unknown): value is AssetDraft {
  return (
    record(value) &&
    strings(
      Object.fromEntries(
        Object.entries(value).filter(([key]) => key !== 'marketData'),
      ),
      ['id', 'kind', 'payoutType', ...assetFields.map((field) => field.key)],
    ) &&
    record(value) &&
    (!('marketData' in value) || isMarketObservations(value.marketData)) &&
    ['stock', 'etf', 'mutual-fund', 'bond'].includes(String(value.kind)) &&
    ['stock', 'bond'].includes(String(value.payoutType))
  )
}
function isMix(value: unknown): value is MixDraft {
  return (
    record(value) &&
    Object.keys(value).length === 6 &&
    ['id', 'name', 'rebalance', 'threshold', 'distributions'].every(
      (key) => typeof value[key] === 'string' && value[key].length <= 100000,
    ) &&
    ['none', 'annual', 'threshold'].includes(String(value.rebalance)) &&
    ['reinvest', 'retain'].includes(String(value.distributions)) &&
    Array.isArray(value.weights) &&
    value.weights.length <= 200 &&
    value.weights.every((holding: unknown) =>
      strings(holding, ['assetId', 'weight']),
    )
  )
}
function isResearch(value: unknown): value is ResearchDraft {
  if (
    !record(value) ||
    Object.keys(value).length !== 3 ||
    !Array.isArray(value.assets) ||
    value.assets.length > 200 ||
    !Array.isArray(value.mixes) ||
    value.mixes.length > 20 ||
    !strings(value.settings, [
      'startMonth',
      'months',
      'startingAmount',
      'contribution',
      'target',
      'ordinaryTax',
      'qualifiedTax',
      'gainTax',
    ])
  )
    return false
  const assets: unknown[] = value.assets
  const mixes: unknown[] = value.mixes
  if (!assets.every(isAsset) || !mixes.every(isMix)) return false
  if (!uniqueIds(assets)) return false
  const ids = new Set(assets.map((asset) => asset.id))
  if (
    !mixes.every((mix) => {
      const seen = new Set<string>()
      return mix.weights.every((holding) => {
        if (!ids.has(holding.assetId) || seen.has(holding.assetId)) return false
        seen.add(holding.assetId)
        return true
      })
    })
  )
    return false
  return uniqueIds(mixes)
}

export function serializeLibrary(draft: ResearchDraft): Result<string> {
  if (!isResearch(draft)) return { ok: false, error: malformed }
  const text =
    JSON.stringify({ format, version: 2, library: draft }, null, 2) + '\n'
  return new TextEncoder().encode(text).byteLength > maximumLibraryBytes
    ? { ok: false, error: tooLarge }
    : { ok: true, value: text }
}
export function parseLibrary(text: string): Result<ResearchDraft> {
  if (
    text.length > maximumLibraryBytes ||
    new TextEncoder().encode(text).byteLength > maximumLibraryBytes
  )
    return { ok: false, error: tooLarge }
  let value: unknown
  try {
    value = JSON.parse(text.replace(/^\uFEFF/, ''))
  } catch (error) {
    if (!(error instanceof SyntaxError)) throw error
    return {
      ok: false,
      error: 'The selected file is not valid JSON. Nothing was changed.',
    }
  }
  if (
    !record(value) ||
    Object.keys(value).length !== 3 ||
    value.format !== format ||
    (value.version !== 1 && value.version !== 2) ||
    !isResearch(value.library)
  )
    return { ok: false, error: malformed }
  return { ok: true, value: value.library }
}
export async function readLibrary(
  file: Pick<File, 'size' | 'text'>,
): Promise<Result<ResearchDraft>> {
  if (file.size > maximumLibraryBytes) return { ok: false, error: tooLarge }
  let text: string
  try {
    text = await file.text()
  } catch {
    return {
      ok: false,
      error: 'The selected file could not be read. Nothing was changed.',
    }
  }
  return parseLibrary(text)
}
export function downloadLibrary(text: string): Result<null> {
  let url: string | undefined
  const link = document.createElement('a')
  try {
    url = URL.createObjectURL(new Blob([text], { type: 'application/json' }))
    link.href = url
    link.download = 'asset-library.private.json'
    document.body.append(link)
    link.click()
  } catch {
    return {
      ok: false,
      error:
        'The browser could not start the download. Your library is still open; try again.',
    }
  } finally {
    link.remove()
    if (url) {
      const objectUrl = url
      setTimeout(() => URL.revokeObjectURL(objectUrl), 1000)
    }
  }
  return { ok: true, value: null }
}
