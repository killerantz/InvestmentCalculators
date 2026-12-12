import type {
  AccountDraft,
  ChangeDraft,
  PhaseDraft,
  PlanDraft,
  RateDraft,
} from './draft'
import type {
  CashFlowDraft,
  ExpenseDraft,
  FinanceDraft,
  IncomeDraft,
  TransferDraft,
} from './financeDraft'
import type { AccountTaxDraft, TaxDraft, TaxPhaseDraft } from './taxDraft'
import type {
  BracketDraft,
  DeductionDraft,
  TaxBracketDraft,
  TaxRuleDraft,
} from './bracketDraft'
import type { StrategyDraft } from './strategyDraft'
import type { RmdDraft, RmdAccountDraft } from './rmdDraft'
import type { StressDraft, StressExpenseDraft } from './stressDraft'
import type { GoalDraft, ReminderDraft } from './goalDraft'
import type { GoalExperimentDraft } from './goalExperiment'

type Check<T> = (value: unknown) => value is T
const text: Check<string> = (value) => typeof value === 'string'
const boolean: Check<boolean> = (value) => typeof value === 'boolean'
const record: Check<Record<string, unknown>> = (
  value,
): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)
const safeKey = (key: string) =>
  key !== 'prototype' && !(key in Object.prototype)
const identifier: Check<string> = (value): value is string =>
  text(value) && value.length > 0 && safeKey(value)
const reference: Check<string> = (value): value is string =>
  text(value) && (value === '' || safeKey(value))
const optional =
  <T>(check: Check<T>): Check<T | undefined> =>
  (value): value is T | undefined =>
    value === undefined || check(value)
const nullable =
  <T>(check: Check<T>): Check<T | null> =>
  (value): value is T | null =>
    value === null || check(value)
const choice =
  <T extends string>(...values: T[]): Check<T> =>
  (value): value is T =>
    text(value) && values.some((item) => item === value)

function list<T>(check: Check<T>): Check<T[]> {
  return (value): value is T[] => Array.isArray(value) && value.every(check)
}

function entities<T extends { id: string }>(check: Check<T>): Check<T[]> {
  const array = list(check)
  return (value): value is T[] =>
    array(value) && new Set(value.map((item) => item.id)).size === value.length
}

function dictionary<T>(check: Check<T>): Check<Record<string, T>> {
  return (value): value is Record<string, T> =>
    record(value) &&
    Object.entries(value).every(([key, item]) => safeKey(key) && check(item))
}

/** Check every declared field, including disabled drafts; never discard unknown data. */
function shape<T extends object>(fields: {
  [K in keyof T]-?: Check<T[K]>
}): Check<T> {
  const entries: [string, Check<unknown>][] = Object.entries(fields)
  return (value): value is T =>
    record(value) &&
    Object.keys(value).every((key) => Object.hasOwn(fields, key)) &&
    entries.every(([key, check]) =>
      check(Object.hasOwn(value, key) ? value[key] : undefined),
    )
}

const order: Check<string[]> = (value): value is string[] =>
  list(identifier)(value) && new Set(value).size === value.length
const rateFields = {
  rateKind: text,
  annualRate: text,
  compounding: text,
}
const rate = shape<RateDraft>(rateFields)
const account = shape<AccountDraft>({
  ...rateFields,
  id: identifier,
  label: text,
  kind: text,
  owner: text,
  balance: text,
  priorYearEndBalance: optional(text),
  contribution: text,
  withdrawal: text,
  fee: text,
})
const change = shape<ChangeDraft>({
  contribution: nullable(text),
  withdrawal: nullable(text),
  fee: nullable(text),
  rate: nullable(rate),
})
const cashFlow = shape<CashFlowDraft>({
  spending: nullable(text),
  spendingIncrease: optional(nullable(text)),
  withdrawalOrder: nullable(order),
})
const phase = shape<PhaseDraft>({
  id: identifier,
  label: text,
  person: text,
  years: text,
  months: text,
  changes: dictionary(change),
  cashFlow: optional(cashFlow),
})
const income = shape<IncomeDraft>({
  id: identifier,
  label: text,
  kind: text,
  person: text,
  years: text,
  months: text,
  amount: text,
  increase: text,
})
const expense = shape<ExpenseDraft>({
  id: identifier,
  label: text,
  person: text,
  years: text,
  months: text,
  endYears: text,
  endMonths: text,
  endEnabled: boolean,
  frequency: text,
  amount: text,
  increase: text,
})
const transfer = shape<TransferDraft>({
  id: identifier,
  label: optional(text),
  phaseId: reference,
  endPhaseId: optional(nullable(reference)),
  kind: text,
  sourceAccountId: reference,
  destinationAccountId: reference,
  amount: text,
  amountKind: optional(text),
  annualPercentage: optional(text),
})
const finance = shape<FinanceDraft>({
  incomes: entities(income),
  transfers: optional(entities(transfer)),
  cashAccountId: reference,
  spending: text,
  spendingIncrease: optional(text),
  expenses: optional(entities(expense)),
  withdrawalOrder: order,
  inflation: text,
})
const bracket = shape<TaxBracketDraft>({ upTo: text, rate: text })
const rule = shape<TaxRuleDraft>({
  id: identifier,
  label: text,
  effectiveYear: text,
  referenceYear: text,
  filingStatus: choice(
    'single',
    'married-joint',
    'married-separate',
    'head-of-household',
    'surviving-spouse',
  ),
  standardDeduction: text,
  age65Deduction: text,
  otherOrdinaryIncome: text,
  otherPreferentialIncome: text,
  magiAdjustment: text,
  ordinaryBrackets: list(bracket),
  preferentialBrackets: list(bracket),
})
const deduction = shape<DeductionDraft>({
  id: identifier,
  label: text,
  startYear: text,
  endYear: text,
  amount: text,
})
const brackets = shape<BracketDraft>({
  rules: entities(rule),
  deductions: entities(deduction),
  seniorDeduction: shape<BracketDraft['seniorDeduction']>({
    startYear: text,
    endYear: text,
    amountPerPerson: text,
    singlePhaseout: text,
    jointPhaseout: text,
    phaseoutRate: text,
  }),
})
const accountTax = shape<AccountTaxDraft>({
  costBasis: text,
  dividendYield: text,
  qualifiedShare: text,
})
const phaseTax = shape<TaxPhaseDraft>({
  ordinaryRate: optional(text),
  capitalGainsRate: optional(text),
  qualifiedDividendRate: optional(text),
  paymentOrder: optional(nullable(order)),
})
const taxes = shape<TaxDraft>({
  enabled: boolean,
  mode: optional(choice('flat', 'brackets')),
  brackets: optional(brackets),
  paymentOrder: optional(order),
  ordinaryRate: text,
  capitalGainsRate: text,
  qualifiedDividendRate: text,
  accounts: dictionary(accountTax),
  incomeShares: dictionary(text),
  phaseRates: dictionary(phaseTax),
})
const strategy = shape<StrategyDraft>({
  id: identifier,
  label: text,
  withdrawalOrder: nullable(order),
  taxOrder: (value): value is StrategyDraft['taxOrder'] =>
    value === 'shared' || value === 'spending' || order(value),
  phaseOrders: dictionary(
    shape<StrategyDraft['phaseOrders'][string]>({
      withdrawal: optional(order),
      tax: optional(nullable(order)),
    }),
  ),
  conversion: shape<StrategyDraft['conversion']>({
    mode: choice('shared', 'none', 'fixed', 'bracket'),
    sourceAccountId: reference,
    destinationAccountId: reference,
    amount: text,
    phaseId: reference,
    endPhaseId: reference,
    startYear: text,
    endYear: text,
    maximumRate: text,
  }),
})
const plan = shape<PlanDraft>({
  id: identifier,
  label: text,
  startMonth: text,
  horizonMonths: text,
  duration: optional(
    shape<NonNullable<PlanDraft['duration']>>({ years: text, months: text }),
  ),
  primaryYears: text,
  primaryMonths: text,
  partnerEnabled: boolean,
  partnerYears: text,
  partnerMonths: text,
  accounts: entities(account),
  phases: entities(phase),
  finance: optional(finance),
  taxes: optional(taxes),
  strategies: optional(entities(strategy)),
  goals: optional(
    entities(
      shape<GoalDraft>({
        id: identifier,
        label: text,
        enabled: boolean,
        kind: choice('balance', 'reserve', 'legacy'),
        amount: text,
        targetMonth: text,
        accountIds: order,
      }),
    ),
  ),
  reminders: optional(
    entities(
      shape<ReminderDraft>({
        id: identifier,
        label: text,
        notes: text,
        reviewDate: text,
        completed: boolean,
      }),
    ),
  ),
  goalExperiments: optional(
    entities(
      shape<GoalExperimentDraft>({
        id: identifier,
        label: text,
        goalId: reference,
        accountId: reference,
        phaseId: reference,
        extraSavings: text,
        spendingReduction: text,
        targetMonth: text,
        savingsLimit: text,
      }),
    ),
  ),
  stresses: optional(
    entities(
      shape<StressDraft>({
        id: identifier,
        label: text,
        kind: choice('downturn', 'inflation', 'expense', 'longevity'),
        accountIds: order,
        startYear: text,
        decline: text,
        recovery: text,
        inflationPoints: text,
        spendingPoints: text,
        extraYears: text,
        expenses: entities(
          shape<StressExpenseDraft>({
            id: identifier,
            label: text,
            enabled: boolean,
            amount: text,
            year: text,
            month: text,
          }),
        ),
      }),
    ),
  ),
  rmd: optional(
    shape<RmdDraft>({
      enabled: boolean,
      accounts: dictionary(
        shape<RmdAccountDraft>({ startAge: text, priorDistributions: text }),
      ),
      factors: list(
        shape<RmdDraft['factors'][number]>({ age: text, divisor: text }),
      ),
    }),
  ),
})

export function isPlanFileDraft(value: unknown): value is PlanDraft {
  return (
    plan(value) &&
    value.accounts.length > 0 &&
    value.phases.length > 0 &&
    // The comparison uses "base" for the non-strategy result.
    !value.strategies?.some((item) => item.id === 'base')
  )
}
