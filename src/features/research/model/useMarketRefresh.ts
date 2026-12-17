import { useState } from 'react'
import {
  marketFields,
  marketFieldLabels,
  isMarketSymbol,
  type MarketField,
  type MarketProvider,
  type MarketSnapshot,
  type MarketStatus,
} from '../../../shared/marketData'
import type { DataTableProps } from '@ui'
import type { AssetDraft } from './library'
import { fetchProviderStatus, fetchSnapshot } from './marketRefresh'

export function provenanceTable(asset: AssetDraft): DataTableProps {
  return {
    caption:
      'Saved provider observations (manual edits may differ from the last applied value)',
    columns: [
      'Field',
      'Applied provider value',
      'Source',
      'Provider as-of',
      'Retrieved (UTC)',
      'Definition',
    ],
    rows: marketFields.flatMap((field) => {
      const observation = asset.marketData?.[field]
      return observation
        ? [
            {
              id: field,
              cells: [
                marketFieldLabels[field],
                observation.value,
                observation.source,
                observation.asOf || 'Not supplied',
                observation.retrievedAt,
                observation.definition,
              ],
            },
          ]
        : []
    }),
  }
}
export function useMarketRefresh(
  asset: AssetDraft | undefined,
  apply: (
    base: AssetDraft,
    snapshot: MarketSnapshot,
    fields: MarketField[],
  ) => boolean,
) {
  const [provider, setProvider] = useState<MarketProvider>('twelve')
  const [status, setStatus] = useState<MarketStatus | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [preview, setPreview] = useState<{
    base: AssetDraft
    snapshot: MarketSnapshot
  } | null>(null)
  const [selected, setSelected] = useState<MarketField[]>([])
  const currentPreview = preview?.base.id === asset?.id ? preview : null
  return {
    provider,
    canRefresh: !!asset && isMarketSymbol(asset.symbol.trim().toUpperCase()),
    busy,
    error,
    setProvider: (value: string) => {
      if (value !== 'fmp' && value !== 'twelve')
        throw new Error('Unsupported market-data provider.')
      setProvider(value)
      setPreview(null)
      setError('')
    },
    status: status
      ? ({
          caption:
            'Local provider budgets (requests in this server process, not authoritative account usage)',
          columns: [
            'Provider',
            'Key configured',
            'Requests this UTC day',
            'Requests in last minute',
          ],
          rows: status.providers.map((item) => ({
            id: item.id,
            cells: [
              item.id === 'fmp' ? 'FMP' : 'Twelve Data',
              item.configured ? 'Yes (key stays server-side)' : 'No',
              `${item.dailyUsed} / ${item.dailyLimit}`,
              `${item.minuteUsed} / ${item.minuteLimit}`,
            ],
          })),
        } satisfies DataTableProps)
      : null,
    check: async () => {
      setBusy(true)
      setError('')
      try {
        const result = await fetchProviderStatus()
        if (result.ok) setStatus(result.value)
        else {
          setStatus(null)
          setError(result.error)
        }
      } finally {
        setBusy(false)
      }
    },
    refresh: async () => {
      if (!asset) {
        setError('Add and select an asset before refreshing.')
        return
      }
      if (!isMarketSymbol(asset.symbol.trim().toUpperCase())) {
        setError('Enter a single provider-specific symbol before refreshing.')
        return
      }
      const base = structuredClone(asset)
      setBusy(true)
      setError('')
      setPreview(null)
      setStatus(null)
      try {
        const result = await fetchSnapshot(provider, base)
        if (!result.ok) {
          setError(result.error)
          return
        }
        if (
          result.value.symbol !== base.symbol.trim().toUpperCase() ||
          result.value.provider !== provider
        ) {
          setError(
            'The provider response does not match the requested asset. Nothing was changed.',
          )
          return
        }
        setPreview({ base, snapshot: result.value })
        setSelected(
          marketFields.filter((field) => !!result.value.observations[field]),
        )
      } finally {
        setBusy(false)
      }
    },
    preview: currentPreview
      ? {
          symbol: currentPreview.snapshot.symbol,
          cached: currentPreview.snapshot.cached,
          warnings: currentPreview.snapshot.warnings,
          unavailable: marketFields
            .filter((field) => !currentPreview.snapshot.observations[field])
            .map((field) => marketFieldLabels[field])
            .join(', '),
          fields: marketFields.flatMap((field) => {
            const observation = currentPreview.snapshot.observations[field]
            return observation
              ? [
                  {
                    id: field,
                    label: `${marketFieldLabels[field]}: ${currentPreview.base[field] || '(blank)'} -> ${observation.value}`,
                    checked: selected.includes(field),
                    toggle: (checked: boolean) =>
                      setSelected((current) =>
                        checked
                          ? [...new Set([...current, field])]
                          : current.filter((key) => key !== field),
                      ),
                  },
                ]
              : []
          }),
          table: {
            caption: 'Review returned observations before applying',
            columns: [
              'Field',
              'Returned value',
              'Source',
              'Provider as-of',
              'Retrieved (UTC)',
              'Definition',
            ],
            rows: marketFields.flatMap((field) => {
              const item = currentPreview.snapshot.observations[field]
              return item
                ? [
                    {
                      id: field,
                      cells: [
                        marketFieldLabels[field],
                        item.value,
                        item.source,
                        item.asOf || 'Not supplied',
                        item.retrievedAt,
                        item.definition,
                      ],
                    },
                  ]
                : []
            }),
          } satisfies DataTableProps,
        }
      : null,
    discard: () => {
      setPreview(null)
      setError('')
    },
    apply: () => {
      if (!currentPreview) {
        setError('Select the asset associated with this preview.')
        return
      }
      if (apply(currentPreview.base, currentPreview.snapshot, selected))
        setPreview(null)
    },
  }
}
