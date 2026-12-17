import type { MarketObservations } from '../../../shared/marketData'

export const assetFields = [
  { key: 'name', label: 'Asset name' },
  { key: 'symbol', label: 'Symbol' },
  { key: 'exchange', label: 'Exchange / identifier' },
  {
    key: 'currency',
    label: 'Currency',
    help: 'Use an ISO currency code. Portfolio scenarios currently require USD; no currency conversion is modeled.',
  },
  { key: 'sector', label: 'Sector / exposure' },
  { key: 'region', label: 'Region' },
  { key: 'source', label: 'Manual snapshot source / reference' },
  { key: 'asOf', label: 'Manual snapshot date (YYYY-MM-DD)' },
  { key: 'price', label: 'Current price / NAV', numeric: true },
  {
    key: 'pe',
    label: 'Trailing P/E',
    numeric: true,
    help: 'Leave blank when unavailable or not meaningful. Compare like periods and similar businesses.',
  },
  { key: 'eps', label: 'Trailing 12-month EPS', numeric: true },
  {
    key: 'yield',
    label: 'Observed yield (%)',
    numeric: true,
    help: 'Record its definition in Yield basis. This observation does not automatically set the scenario payout assumption.',
  },
  { key: 'yieldBasis', label: 'Yield basis / period' },
  { key: 'beta', label: 'Beta', numeric: true },
  { key: 'betaBasis', label: 'Beta benchmark / measurement period' },
  { key: 'expenseRatio', label: 'Fund expense ratio (%)', numeric: true },
  {
    key: 'rating',
    label: 'Rating, source and date',
    help: 'Optional sourced research, not an app-generated quality score.',
  },
  { key: 'thesis', label: 'Investment thesis / goals served' },
  { key: 'governance', label: 'Governance evidence and references' },
  { key: 'risks', label: 'Risks / reasons to reconsider' },
  {
    key: 'placement',
    label: 'Account-placement research notes',
    help: 'Taxable, traditional and Roth trade-offs depend on your assumptions. This is not an account recommendation.',
  },
  { key: 'historySource', label: 'Historical source / adjustment methodology' },
  {
    key: 'history',
    label: 'Monthly total-return index history',
    help: 'Optional: consecutive month-end observations, such as 2025-01:100, 2025-02:102. Use a split-adjusted, distribution-reinvested total-return index, not raw prices. Paste comma-separated entries. Scale is arbitrary; comparisons normalize the common window to 100.',
  },
  {
    key: 'priceGrowth',
    label: 'Assumed annual price growth (%)',
    numeric: true,
    help: 'Future scenario assumption, not historical CAGR. Excludes distributions and should already reflect ongoing fund expenses. No separate expense-ratio deduction.',
  },
  {
    key: 'distributionYield',
    label: 'Assumed annual distribution yield (%)',
    numeric: true,
    help: 'Future payout assumption, separate from price growth. Do not enter total return as price growth as well.',
  },
  {
    key: 'qualifiedShare',
    label: 'Qualified share of stock distributions (%)',
    numeric: true,
    help: 'Enter zero for bond interest. The model does not determine tax eligibility.',
  },
] as const

export type AssetField = (typeof assetFields)[number]['key']
export type AssetDraft = Record<AssetField, string> & {
  id: string
  kind: string
  payoutType: string
  marketData?: MarketObservations
}
export type MixDraft = {
  id: string
  name: string
  rebalance: string
  threshold: string
  distributions: string
  weights: { assetId: string; weight: string }[]
}
export type ResearchDraft = {
  assets: AssetDraft[]
  mixes: MixDraft[]
  settings: {
    startMonth: string
    months: string
    startingAmount: string
    contribution: string
    target: string
    ordinaryTax: string
    qualifiedTax: string
    gainTax: string
  }
}

export function newAsset(id: string): AssetDraft {
  return {
    id,
    kind: 'stock',
    payoutType: 'stock',
    name: 'New asset',
    symbol: '',
    exchange: '',
    currency: 'USD',
    sector: '',
    region: '',
    source: '',
    asOf: '',
    price: '',
    pe: '',
    eps: '',
    yield: '',
    yieldBasis: '',
    beta: '',
    betaBasis: '',
    expenseRatio: '',
    rating: '',
    thesis: '',
    governance: '',
    risks: '',
    placement: '',
    historySource: '',
    history: '',
    priceGrowth: '',
    distributionYield: '',
    qualifiedShare: '',
  }
}

export function newMix(id: string): MixDraft {
  return {
    id,
    name: 'New mix',
    rebalance: 'none',
    threshold: '5',
    distributions: 'reinvest',
    weights: [],
  }
}

export function newResearch(): ResearchDraft {
  return {
    assets: [],
    mixes: [],
    settings: {
      startMonth: '2026-01',
      months: '120',
      startingAmount: '100000',
      contribution: '0',
      target: '',
      ordinaryTax: '0',
      qualifiedTax: '0',
      gainTax: '0',
    },
  }
}

export function removeAsset(draft: ResearchDraft, id: string): void {
  draft.assets = draft.assets.filter((asset) => asset.id !== id)
  for (const mix of draft.mixes)
    mix.weights = mix.weights.filter((holding) => holding.assetId !== id)
}

export function exampleResearch(): ResearchDraft {
  const draft = newResearch()
  draft.assets = [
    {
      ...newAsset('example-equity'),
      name: 'Synthetic equity fund',
      symbol: 'EXAMPLE-E',
      kind: 'etf',
      sector: 'Broad equities',
      source: 'Synthetic example, not a real security',
      asOf: '2026-01-01',
      priceGrowth: '5',
      distributionYield: '2',
      qualifiedShare: '100',
      historySource: 'Synthetic total-return index, not market history',
      history: '2025-01:100, 2025-02:105, 2025-03:95, 2025-04:103',
    },
    {
      ...newAsset('example-bonds'),
      name: 'Synthetic bond fund',
      symbol: 'EXAMPLE-B',
      kind: 'etf',
      payoutType: 'bond',
      sector: 'Bonds',
      source: 'Synthetic example, not a real security',
      asOf: '2026-01-01',
      priceGrowth: '1',
      distributionYield: '3',
      qualifiedShare: '0',
      historySource: 'Synthetic total-return index, not market history',
      history: '2025-01:100, 2025-02:101, 2025-03:100.5, 2025-04:102',
    },
  ]
  draft.mixes = [
    {
      ...newMix('example-single'),
      name: 'Single equity fund',
      weights: [{ assetId: 'example-equity', weight: '100' }],
    },
    {
      ...newMix('example-balanced'),
      name: '60 / 40 annual rebalance',
      rebalance: 'annual',
      weights: [
        { assetId: 'example-equity', weight: '60' },
        { assetId: 'example-bonds', weight: '40' },
      ],
    },
  ]
  return draft
}
