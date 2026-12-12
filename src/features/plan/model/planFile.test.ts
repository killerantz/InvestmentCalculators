import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  createExamplePlan,
  emptyChange,
  newAccount,
  planContainsId,
  type PlanDraft,
} from './draft'
import { newExpense } from './financeDraft'
import { newTaxDraft } from './taxDraft'
import { newBracketDraft } from './bracketDraft'
import { newRmdDraft } from './rmdDraft'
import { newStrategy } from './strategyDraft'
import { compareStrategies } from './strategyComparison'
import { evaluateProjection } from './evaluateProjection'
import {
  maximumPlanFileBytes,
  parsePlanFile,
  planFileFormat,
  planFileVersion,
  readPlanFile,
  requestPlanDownload,
  serializePlanFile,
} from './planFile'

function completePlan(): PlanDraft {
  const plan = createExamplePlan()
  plan.label = 'Synthetic savings plan'
  plan.rmd = {
    ...newRmdDraft(),
    enabled: true,
    accounts: { ira: { startAge: '73', priorDistributions: '0' } },
  }
  plan.horizonMonths = '24'
  plan.duration = { years: '2', months: '0' }
  plan.accounts = [
    { ...newAccount('cash'), balance: '50000.00' },
    {
      ...newAccount('ira'),
      kind: 'traditional-ira',
      balance: '200000',
      priorYearEndBalance: '190000',
      annualRate: '5',
    },
    { ...newAccount('roth'), kind: 'roth-ira', annualRate: '5' },
    {
      ...newAccount('broker'),
      kind: 'taxable',
      balance: '20000',
      annualRate: '5',
    },
  ].map((account) => ({ ...account, label: account.id }))
  plan.phases = [
    plan.phases[0]!,
    {
      id: 'later',
      label: 'Later',
      person: 'primary',
      years: '41',
      months: '0',
      changes: {
        ira: {
          ...emptyChange(),
          fee: '0.25',
          rate: { rateKind: 'effective', annualRate: '4', compounding: '12' },
        },
      },
      cashFlow: {
        spending: '1200',
        spendingIncrease: '3',
        withdrawalOrder: ['broker', 'ira', 'cash'],
      },
    },
  ]
  plan.finance = {
    cashAccountId: 'cash',
    spending: '1000.00',
    spendingIncrease: '2.50',
    inflation: '2',
    withdrawalOrder: ['cash', 'broker', 'ira'],
    incomes: [
      {
        id: 'income-1',
        label: 'Pension',
        kind: 'pension',
        person: 'primary',
        years: '40',
        months: '0',
        amount: '100',
        increase: '1',
      },
    ],
    expenses: [
      {
        ...newExpense('expense-1'),
        label: 'Travel',
        years: '40',
        frequency: 'annual',
        amount: '1000',
        endEnabled: true,
        endYears: '41',
        endMonths: '6',
      },
    ],
    transfers: [
      {
        id: 'transfer-1',
        label: 'Payout',
        phaseId: 'start',
        endPhaseId: null,
        kind: 'transfer',
        sourceAccountId: 'ira',
        destinationAccountId: 'cash',
        amount: '',
        amountKind: 'annual-percentage',
        annualPercentage: '1',
      },
      {
        id: 'transfer-2',
        label: 'Conversion',
        phaseId: 'later',
        kind: 'roth-conversion',
        sourceAccountId: 'ira',
        destinationAccountId: 'roth',
        amount: '100',
      },
    ],
  }
  const brackets = newBracketDraft()
  brackets.rules.push({
    ...structuredClone(brackets.rules[0]!),
    id: 'future',
    label: 'Future assumptions',
    effectiveYear: '2027',
    standardDeduction: '17000',
  })
  brackets.deductions.push({
    id: 'deduction-1',
    label: 'Temporary assumption',
    startYear: '2026',
    endYear: '2026',
    amount: '1000',
  })
  plan.taxes = {
    ...newTaxDraft(),
    enabled: true,
    mode: 'brackets',
    brackets,
    ordinaryRate: '20',
    capitalGainsRate: '15',
    qualifiedDividendRate: '15',
    accounts: {
      broker: { costBasis: '15000', dividendYield: '2', qualifiedShare: '80' },
    },
    incomeShares: { 'income-1': '100' },
    paymentOrder: ['cash', 'broker'],
    phaseRates: { later: { ordinaryRate: '22', paymentOrder: null } },
  }
  plan.strategies = ['shared', 'none', 'fixed', 'bracket'].map(
    (mode, index) => {
      const strategy = newStrategy(plan, `strategy-${index + 1}`)
      if (
        mode !== 'shared' &&
        mode !== 'none' &&
        mode !== 'fixed' &&
        mode !== 'bracket'
      )
        throw new Error('Unexpected test mode.')
      strategy.label = mode
      strategy.conversion.mode = mode
      strategy.conversion.amount = '200'
      strategy.conversion.endPhaseId = 'later'
      strategy.taxOrder = ['cash']
      strategy.withdrawalOrder = ['cash', 'ira']
      strategy.phaseOrders.later = { withdrawal: ['ira', 'broker'], tax: null }
      return strategy
    },
  )
  return plan
}

function envelope(plan: unknown, extra: Record<string, unknown> = {}) {
  return JSON.stringify({
    format: planFileFormat,
    version: planFileVersion,
    plan,
    ...extra,
  })
}

function roundTrip(plan: PlanDraft) {
  const saved = serializePlanFile(plan)
  if (!saved.ok) throw new Error(saved.error)
  const loaded = parsePlanFile(saved.value)
  if (!loaded.ok) throw new Error(loaded.error)
  return loaded.value
}

describe('local plan files', () => {
  it('round-trips every draft layer and reproduces all strategy results without sharing references', () => {
    const plan = completePlan()
    const before = structuredClone(plan)
    const loaded = roundTrip(plan)
    expect(loaded).toEqual(plan)
    const originalResults = compareStrategies(plan)
    expect(originalResults.ok).toBe(true)
    expect(compareStrategies(loaded)).toEqual(originalResults)
    loaded.taxes!.brackets!.rules[1]!.ordinaryBrackets[0]!.upTo = '13000'
    loaded.strategies![0]!.phaseOrders.later!.withdrawal!.reverse()
    loaded.phases[1]!.changes.ira!.rate!.annualRate = '6'
    expect(plan).toEqual(before)
  })

  it('preserves unfinished inputs and inactive assumptions rather than requiring a valid projection', () => {
    const plan = completePlan()
    plan.label = ''
    plan.accounts[0]!.balance = ''
    plan.finance!.transfers![0]!.destinationAccountId = ''
    plan.phases[1]!.cashFlow!.spending = null
    plan.phases[1]!.cashFlow!.spendingIncrease = null
    plan.taxes!.enabled = false
    plan.taxes!.brackets!.rules[0]!.standardDeduction = 'not finished'
    plan.strategies![0]!.conversion.startYear = ''
    plan.rmd!.enabled = false
    plan.rmd!.accounts.ira!.startAge = ''
    plan.rmd!.factors[0]!.divisor = 'unfinished'
    expect(roundTrip(plan)).toEqual(plan)
    expect(evaluateProjection(roundTrip(plan)).ok).toBe(false)
    const minimal = createExamplePlan()
    delete minimal.finance
    expect(roundTrip(minimal)).toEqual(minimal)
  })

  it.each([
    ['missing plan', undefined],
    ['null plan', null],
    [
      'missing account fields',
      { ...createExamplePlan(), accounts: [{ id: 'cash' }] },
    ],
    ['empty accounts', { ...createExamplePlan(), accounts: [] }],
    ['empty phases', { ...createExamplePlan(), phases: [] }],
    ['non-string input', { ...createExamplePlan(), primaryYears: 40 }],
    ['unknown field', { ...createExamplePlan(), projection: {} }],
    [
      'duplicate IDs',
      {
        ...createExamplePlan(),
        accounts: [newAccount('same'), newAccount('same')],
      },
    ],
    [
      'unsafe ID',
      { ...createExamplePlan(), accounts: [newAccount('__proto__')] },
    ],
    [
      'unsafe reference',
      {
        ...createExamplePlan(),
        finance: {
          ...createExamplePlan().finance,
          cashAccountId: 'constructor',
        },
      },
    ],
    [
      'duplicate order',
      {
        ...createExamplePlan(),
        finance: {
          ...createExamplePlan().finance,
          withdrawalOrder: ['cash', 'cash'],
        },
      },
    ],
  ])('rejects %s without leaking file contents', (_, plan) => {
    const result = parsePlanFile(envelope(plan))
    expect(result.ok).toBe(false)
    if (result.ok) throw new Error('Expected rejection.')
    expect(result.error).not.toContain('Illustrative')
  })

  it('checks nested disabled fields, dictionary keys, and strategy identities', () => {
    const plan = completePlan()
    plan.taxes!.enabled = false
    const cases = [
      {
        ...plan,
        taxes: { ...plan.taxes, accounts: { broker: { costBasis: 5 } } },
      },
      {
        ...plan,
        phases: [
          {
            ...plan.phases[0],
            changes: JSON.parse(
              '{"__proto__":{"contribution":null,"withdrawal":null,"fee":null,"rate":null}}',
            ),
          },
        ],
      },
      { ...plan, taxes: { ...plan.taxes, phaseRates: { toString: {} } } },
      {
        ...plan,
        taxes: {
          ...plan.taxes,
          brackets: { ...plan.taxes!.brackets, seniorDeduction: null },
        },
      },
      { ...plan, strategies: [{ ...plan.strategies![0], id: 'base' }] },
      { ...plan, strategies: [plan.strategies![0], plan.strategies![0]] },
      {
        ...plan,
        strategies: [
          {
            ...plan.strategies![0],
            conversion: { ...plan.strategies![0]!.conversion, mode: 'unknown' },
          },
        ],
      },
    ]
    for (const value of cases)
      expect(parsePlanFile(envelope(value)).ok).toBe(false)
  })

  it('rejects unrelated files, future versions, and unknown metadata; accepts a UTF-8 BOM', () => {
    for (const text of [
      '{ "sensitive-content":',
      'null',
      '[]',
      JSON.stringify(createExamplePlan()),
      envelope(createExamplePlan(), { format: 'another-app' }),
      envelope(createExamplePlan(), { version: 2 }),
      envelope(createExamplePlan(), { version: '1' }),
      envelope(createExamplePlan(), { report: {} }),
    ]) {
      const result = parsePlanFile(text)
      expect(result.ok).toBe(false)
      if (result.ok) throw new Error('Expected rejection.')
      expect(result.error).not.toContain('sensitive-content')
    }
    expect(parsePlanFile('\uFEFF' + envelope(createExamplePlan()))).toEqual({
      ok: true,
      value: createExamplePlan(),
    })
  })

  it('enforces the byte limit on both save and load, before reading a large file', async () => {
    const plan = createExamplePlan()
    const baseSize = new TextEncoder().encode(envelope(plan)).byteLength
    plan.label += 'x'.repeat(maximumPlanFileBytes - baseSize)
    expect(parsePlanFile(envelope(plan)).ok).toBe(true)
    plan.label += 'x'
    expect(parsePlanFile(envelope(plan)).ok).toBe(false)
    expect(serializePlanFile(plan).ok).toBe(false)
    plan.label = '\u00e9'.repeat(maximumPlanFileBytes / 2)
    expect(envelope(plan).length).toBeLessThan(maximumPlanFileBytes)
    expect(parsePlanFile(envelope(plan)).ok).toBe(false)
    const text = vi.fn(async () => '')
    expect(
      (await readPlanFile({ size: maximumPlanFileBytes + 1, text })).ok,
    ).toBe(false)
    expect(text).not.toHaveBeenCalled()
  })

  it('reads selected file contents, reports I/O failure privately, and permits a retry', async () => {
    const contents = envelope(completePlan())
    expect(
      await readPlanFile({ size: contents.length, text: async () => contents }),
    ).toEqual(parsePlanFile(contents))
    const failed = await readPlanFile({
      size: 10,
      text: async () => {
        throw new Error('private file path')
      },
    })
    expect(failed).toEqual({
      ok: false,
      error:
        'The selected file could not be read. Try selecting it again. No plans were changed.',
    })
    expect(
      (
        await readPlanFile({
          size: contents.length,
          text: async () => contents,
        })
      ).ok,
    ).toBe(true)
  })

  it('recognizes IDs retained in loaded collections before adding new entries', () => {
    const plan = roundTrip(completePlan())
    for (const id of [
      'cash',
      'later',
      'income-1',
      'expense-1',
      'transfer-1',
      'strategy-1',
      'future',
      'deduction-1',
    ])
      expect(planContainsId(plan, id)).toBe(true)
    expect(planContainsId(plan, 'unused-id')).toBe(false)
  })
})

describe('plan download', () => {
  afterEach(() => {
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
    vi.useRealTimers()
  })

  it('requests a local JSON download without putting plan names in filenames, and releases its URL', async () => {
    vi.useFakeTimers()
    const link = { href: '', download: '', click: vi.fn(), remove: vi.fn() }
    vi.stubGlobal('document', {
      createElement: () => link,
      body: { append: vi.fn() },
    })
    const create = vi
      .spyOn(URL, 'createObjectURL')
      .mockReturnValue('blob:local-test')
    const revoke = vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {})
    const text = envelope(completePlan())
    expect(requestPlanDownload(text).ok).toBe(true)
    expect(link.click).toHaveBeenCalledOnce()
    expect(link.download).toBe('life-phase-plan.private.json')
    const blob = create.mock.calls[0]![0]
    if (!(blob instanceof Blob)) throw new Error('Expected JSON Blob.')
    expect(await blob.text()).toBe(text)
    expect(link.remove).toHaveBeenCalledOnce()
    expect(revoke).not.toHaveBeenCalled()
    vi.runAllTimers()
    expect(revoke).toHaveBeenCalledWith('blob:local-test')
  })

  it('reports blocked downloads and still cleans up the object URL', () => {
    vi.useFakeTimers()
    const link = {
      href: '',
      download: '',
      click: () => {
        throw new Error('blocked')
      },
      remove: vi.fn(),
    }
    vi.stubGlobal('document', {
      createElement: () => link,
      body: { append: vi.fn() },
    })
    vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:failed-test')
    const revoke = vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {})
    expect(requestPlanDownload(envelope(createExamplePlan())).ok).toBe(false)
    expect(link.remove).toHaveBeenCalledOnce()
    vi.runAllTimers()
    expect(revoke).toHaveBeenCalledWith('blob:failed-test')
  })
})
