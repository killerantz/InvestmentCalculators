import { useRef, useState } from 'react'
import type { ChoiceFieldProps } from '@ui'
import { compareAssets } from './comparison'
import {
  assetFields,
  exampleResearch,
  newAsset,
  newMix,
  newResearch,
  removeAsset,
  type ResearchDraft,
} from './library'
import { downloadLibrary, readLibrary, serializeLibrary } from './libraryFile'
import { evaluateMixes } from './scenarios'
import { applySnapshot } from './marketRefresh'
import { provenanceTable, useMarketRefresh } from './useMarketRefresh'

export type ResearchField = {
  id: string
  label: string
  value: string
  numeric?: boolean
  help?: string
  options?: ChoiceFieldProps['options']
  onChange: (value: string) => void
}

export function useResearch() {
  const [draft, setDraft] = useState(newResearch)
  const [tab, setTab] = useState('library')
  const [activeAsset, setActiveAsset] = useState('')
  const [selected, setSelected] = useState<string[]>([])
  const [comparison, setComparison] = useState<ReturnType<
    typeof compareAssets
  > | null>(null)
  const [projection, setProjection] = useState<ReturnType<
    typeof evaluateMixes
  > | null>(null)
  const [notice, setNotice] = useState<{
    message: string
    error: boolean
    request: number
  } | null>(null)
  const [busy, setBusy] = useState(false)
  const [pendingLoad, setPendingLoad] = useState<ResearchDraft | null>(null)
  const [pendingRemoval, setPendingRemoval] = useState<{
    kind: 'asset' | 'mix'
    id: string
  } | null>(null)
  const sequence = useRef(0)
  const loading = useRef(false)
  function notify(message: string, error = false) {
    setNotice({ message, error, request: ++sequence.current })
  }
  function update(edit: (next: ResearchDraft) => void) {
    setDraft((current) => {
      const next = structuredClone(current)
      edit(next)
      return next
    })
    setComparison(null)
    setProjection(null)
  }
  function replace(next: ResearchDraft) {
    setDraft(next)
    setSelected(next.assets.map((asset) => asset.id))
    setActiveAsset(next.assets[0]?.id ?? '')
    setComparison(null)
    setProjection(null)
    setPendingLoad(null)
  }
  const currentAsset =
    draft.assets.find((asset) => asset.id === activeAsset) ?? draft.assets[0]
  const market = useMarketRefresh(currentAsset, (base, snapshot, fields) => {
    const result = applySnapshot(draft, base, snapshot, fields)
    if (!result.ok) {
      notify(result.error, true)
      return false
    }
    setDraft(result.value)
    setComparison(null)
    setProjection(null)
    notify(
      `Filled ${fields.length} selected asset form fields from the provider. Notes, history and forward assumptions are unchanged. Save the library to retain these values and their provenance.`,
    )
    return true
  })
  const assetInputs = currentAsset
    ? assetFields.map(({ key, ...field }) => ({
        key,
        input: {
          ...field,
          id: `${currentAsset.id}-${key}`,
          value: currentAsset[key],
          onChange: (value) =>
            update((next) => {
              const item = next.assets.find(
                (item) => item.id === currentAsset.id,
              )
              if (!item) throw new Error('Select an existing asset.')
              item[key] = value
            }),
        } satisfies ResearchField,
      }))
    : []
  const asset = currentAsset
    ? {
        id: currentAsset.id,
        identityFields: assetInputs
          .filter(({ key }) => key === 'symbol' || key === 'exchange')
          .map(({ input }) => input),
        fields: [
          ...assetInputs
            .filter(({ key }) => key !== 'symbol' && key !== 'exchange')
            .map(({ input }) => input),
          ...[
            {
              key: 'kind' as const,
              label: 'Security type',
              options: [
                { value: 'stock', label: 'Company stock' },
                { value: 'etf', label: 'ETF' },
                { value: 'mutual-fund', label: 'Mutual fund' },
                { value: 'bond', label: 'Bond' },
              ],
            },
            {
              key: 'payoutType' as const,
              label: 'Scenario payout treatment',
              options: [
                {
                  value: 'stock',
                  label: 'Stock dividends (including equity funds)',
                },
                {
                  value: 'bond',
                  label: 'Ordinary bond interest (including bond funds)',
                },
              ],
            },
          ].map((field): ResearchField => ({
            id: `${currentAsset.id}-${field.key}`,
            label: field.label,
            options: field.options,
            value: currentAsset[field.key],
            onChange: (value) =>
              update((next) => {
                const item = next.assets.find(
                  (item) => item.id === currentAsset.id,
                )
                if (!item) throw new Error('Select an existing asset.')
                item[field.key] = value
              }),
          })),
        ],
      }
    : null
  const settingFields: readonly (readonly [
    keyof ResearchDraft['settings'],
    string,
    boolean,
  ])[] = [
    ['startMonth', 'Starting month (YYYY-MM)', false],
    ['months', 'Projection months (1-1200)', true],
    ['startingAmount', 'Starting investment ($)', true],
    ['contribution', 'Monthly contribution ($)', true],
    ['target', 'Optional final balance target ($)', true],
    ['ordinaryTax', 'Ordinary-income tax rate (%)', true],
    ['qualifiedTax', 'Qualified-dividend tax rate (%)', true],
    ['gainTax', 'Realized-gain tax rate (%)', true],
  ]
  const settings: ResearchField[] = settingFields.map(
    ([field, label, numeric]) => {
      return {
        id: field,
        label,
        numeric,
        value: draft.settings[field],
        onChange: (value: string) =>
          update((next) => {
            next.settings[field] = value
          }),
      }
    },
  )
  return {
    tab,
    setTab,
    asset,
    market,
    provenance: currentAsset ? provenanceTable(currentAsset) : null,
    settings,
    comparison,
    projection,
    notice,
    busy,
    pendingLoad: pendingLoad !== null,
    pendingRemoval: pendingRemoval !== null,
    canAddAsset: draft.assets.length < 200,
    canAddMix: draft.mixes.length < 20,
    canExample: draft.assets.length === 0 && draft.mixes.length === 0,
    example: () => {
      replace(exampleResearch())
      notify(
        'Loaded synthetic examples. These are not real securities or recommendations.',
      )
    },
    assetOptions: draft.assets.map((item) => ({
      value: item.id,
      label: `${item.name || 'Unnamed asset'}${item.symbol ? ` (${item.symbol})` : ''}`,
    })),
    activeAsset: currentAsset?.id ?? '',
    selectAsset: setActiveAsset,
    addAsset: () => {
      const id = crypto.randomUUID()
      update((next) => {
        next.assets.push(newAsset(id))
      })
      setActiveAsset(id)
      setSelected((current) => [...current, id])
    },
    removeAsset: () => {
      if (!currentAsset) throw new Error('Select an asset to remove.')
      setPendingRemoval({ kind: 'asset', id: currentAsset.id })
    },
    selection: draft.assets.map((item) => ({
      id: item.id,
      label: item.name || 'Unnamed asset',
      checked: selected.includes(item.id),
      toggle: (checked: boolean) => {
        setSelected((current) =>
          checked
            ? [...new Set([...current, item.id])]
            : current.filter((id) => id !== item.id),
        )
        setComparison(null)
      },
    })),
    compare: () =>
      setComparison(
        compareAssets(
          draft.assets.filter((item) => selected.includes(item.id)),
        ),
      ),
    calculate: () => setProjection(evaluateMixes(draft)),
    mixes: draft.mixes.map((mix) => {
      function edit(change: (item: typeof mix) => void) {
        update((next) => {
          const item = next.mixes.find((item) => item.id === mix.id)
          if (!item) throw new Error('Select an existing mix.')
          change(item)
        })
      }
      const fields: ResearchField[] = [
        {
          id: `${mix.id}-name`,
          label: 'Mix name',
          value: mix.name,
          onChange: (value) =>
            edit((item) => {
              item.name = value
            }),
        },
        {
          id: `${mix.id}-rebalance`,
          label: 'Rebalance policy',
          value: mix.rebalance,
          options: [
            { value: 'none', label: 'None' },
            { value: 'annual', label: 'Each December' },
            { value: 'threshold', label: 'Allocation drift threshold' },
          ],
          onChange: (value) =>
            edit((item) => {
              item.rebalance = value
            }),
        },
        {
          id: `${mix.id}-threshold`,
          label: 'Drift threshold (percentage points)',
          numeric: true,
          value: mix.threshold,
          onChange: (value) =>
            edit((item) => {
              item.threshold = value
            }),
        },
        {
          id: `${mix.id}-distributions`,
          label: 'After-tax distributions',
          value: mix.distributions,
          options: [
            { value: 'reinvest', label: 'Reinvest in originating asset' },
            { value: 'retain', label: 'Hold cash until rebalance' },
          ],
          onChange: (value) =>
            edit((item) => {
              item.distributions = value
            }),
        },
      ]
      return {
        id: mix.id,
        name: mix.name || 'Unnamed mix',
        fields,
        weights: draft.assets.map((item) => {
          const holding = mix.weights.find(
            (weight) => weight.assetId === item.id,
          )
          return {
            id: item.id,
            label: `${item.name || 'Unnamed asset'} weight (%)`,
            value: holding?.weight ?? '0',
            onChange: (value: string) =>
              edit((next) => {
                const weight = next.weights.find(
                  (weight) => weight.assetId === item.id,
                )
                if (weight) weight.weight = value
                else next.weights.push({ assetId: item.id, weight: value })
              }),
          }
        }),
        duplicate: () =>
          update((next) => {
            next.mixes.push({
              ...structuredClone(mix),
              id: crypto.randomUUID(),
              name: `${mix.name} copy`,
            })
          }),
        remove: () => setPendingRemoval({ kind: 'mix', id: mix.id }),
      }
    }),
    addMix: () =>
      update((next) => {
        next.mixes.push(newMix(crypto.randomUUID()))
      }),
    cancelRemoval: () => setPendingRemoval(null),
    confirmRemoval: () => {
      if (!pendingRemoval) throw new Error('Select an item to remove.')
      const removal = pendingRemoval
      update((next) => {
        if (removal.kind === 'asset') removeAsset(next, removal.id)
        else next.mixes = next.mixes.filter((mix) => mix.id !== removal.id)
      })
      setSelected((current) => current.filter((id) => id !== removal.id))
      setPendingRemoval(null)
      notify(
        'Removed the item. Review mix weights before recalculating; save again to retain this change.',
      )
    },
    save: () => {
      const file = serializeLibrary(draft)
      if (!file.ok) {
        notify(file.error, true)
        return
      }
      const result = downloadLibrary(file.value)
      notify(
        result.ok
          ? 'Download requested. Check your browser downloads and keep the file private. Later edits need another save.'
          : result.error,
        !result.ok,
      )
    },
    load: async (file: File) => {
      if (loading.current) return
      loading.current = true
      setBusy(true)
      try {
        const result = await readLibrary(file)
        if (!result.ok) {
          notify(result.error, true)
          return
        }
        setPendingLoad(result.value)
      } finally {
        loading.current = false
        setBusy(false)
      }
    },
    cancelLoad: () => setPendingLoad(null),
    confirmLoad: () => {
      if (!pendingLoad) throw new Error('Select a library file to load.')
      replace(pendingLoad)
      notify(
        'Library and mixes loaded. Existing in-memory library replaced; original file unchanged. Calculate to validate assumptions.',
      )
    },
  }
}
export type ResearchModel = ReturnType<typeof useResearch>
