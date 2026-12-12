import type { PlanDraft } from './draft'
import { editorField as field } from './editorFields'
import { financeDraft, inheritedCashFlow } from './financeDraft'
import { inheritedTaxPaymentOrder } from './taxDraft'
import { withdrawalOrderEditor } from './withdrawalOrderEditor'
import { strategyPlan, type StrategyDraft } from './strategyDraft'

export function strategyEditor(
  base: PlanDraft,
  strategy: StrategyDraft,
  update: (edit: (strategy: StrategyDraft) => void) => void,
) {
  const effective = strategyPlan(base, strategy)
  const set = <K extends keyof StrategyDraft>(
    key: K,
    value: StrategyDraft[K],
  ) =>
    update((draft) => {
      draft[key] = value
    })
  const conversion = strategy.conversion
  const editConversion = <K extends keyof StrategyDraft['conversion']>(
    key: K,
    value: StrategyDraft['conversion'][K],
  ) =>
    update((draft) => {
      draft.conversion[key] = value
    })
  const choices = (prefix: string) => [
    { value: '', label: 'Choose an account' },
    ...base.accounts
      .filter((account) => account.kind.startsWith(prefix))
      .map((account) => ({ value: account.id, label: account.label })),
  ]
  const order = (
    ids: readonly string[],
    change: (ids: string[]) => void,
    tax = false,
  ) =>
    withdrawalOrderEditor(
      base,
      ids,
      change,
      '',
      tax ? 'tax payment' : 'withdrawal',
    )
  return {
    fields: [
      field(
        'label',
        'Strategy name',
        strategy.label,
        (value) => set('label', value),
        undefined,
        false,
      ),
    ],
    customWithdrawal: strategy.withdrawalOrder !== null,
    toggleWithdrawal: (checked: boolean) =>
      set(
        'withdrawalOrder',
        checked ? [...financeDraft(base).withdrawalOrder] : null,
      ),
    withdrawal: order(
      strategy.withdrawalOrder ?? financeDraft(base).withdrawalOrder,
      (ids) => set('withdrawalOrder', ids),
    ),
    taxFields: [
      field(
        'taxOrder',
        'Tax-payment strategy',
        typeof strategy.taxOrder === 'string' ? strategy.taxOrder : 'custom',
        (value) => {
          if (value !== 'shared' && value !== 'spending' && value !== 'custom')
            throw new Error('Unsupported tax strategy.')
          set(
            'taxOrder',
            value === 'custom'
              ? [
                  ...(base.taxes?.paymentOrder ??
                    financeDraft(base).withdrawalOrder),
                ]
              : value,
          )
        },
        [
          { value: 'shared', label: 'Use shared plan tax-payment orders' },
          { value: 'spending', label: 'Use this strategy spending order' },
          { value: 'custom', label: 'Choose a separate tax-payment order' },
        ],
      ),
    ],
    customTax: Array.isArray(strategy.taxOrder),
    taxOrder: order(
      Array.isArray(strategy.taxOrder) ? strategy.taxOrder : [],
      (ids) => set('taxOrder', ids),
      true,
    ),
    phases: base.phases.map((phase, index) => {
      const current = strategy.phaseOrders[phase.id]
      const editPhase = (
        change: (entry: NonNullable<typeof current>) => void,
      ) =>
        update((draft) => {
          draft.phaseOrders[phase.id] ??= {}
          change(draft.phaseOrders[phase.id]!)
        })
      const spending = inheritedCashFlow(effective, index + 1).withdrawalOrder
      const tax = inheritedTaxPaymentOrder(effective, index + 1)
      return {
        id: phase.id,
        label: phase.label,
        withdrawalEnabled: current?.withdrawal !== undefined,
        toggleWithdrawal: (checked: boolean) =>
          editPhase((entry) => {
            if (checked) entry.withdrawal = [...spending]
            else delete entry.withdrawal
          }),
        withdrawal: order(current?.withdrawal ?? spending, (ids) =>
          editPhase((entry) => {
            entry.withdrawal = ids
          }),
        ),
        taxEnabled: current?.tax !== undefined,
        toggleTax: (checked: boolean) =>
          editPhase((entry) => {
            if (checked) entry.tax = tax === null ? [...spending] : [...tax]
            else delete entry.tax
          }),
        taxOrder: order(
          current?.tax ?? tax ?? spending,
          (ids) =>
            editPhase((entry) => {
              entry.tax = ids
            }),
          true,
        ),
      }
    }),
    conversionFields: [
      field(
        'conversion',
        'Roth conversion strategy',
        conversion.mode,
        (value) => {
          if (
            value !== 'shared' &&
            value !== 'none' &&
            value !== 'fixed' &&
            value !== 'bracket'
          )
            throw new Error('Unsupported conversion strategy.')
          editConversion('mode', value)
        },
        [
          { value: 'shared', label: 'Use shared plan conversions' },
          { value: 'none', label: 'No Roth conversions' },
          { value: 'fixed', label: 'Fixed monthly conversion' },
          { value: 'bracket', label: 'Fill an ordinary bracket each December' },
        ],
        false,
        'Custom strategies replace only the shared Roth conversions. Ordinary account transfers, scheduled withdrawals, and spending stay unchanged.',
      ),
      ...(['fixed', 'bracket'].includes(conversion.mode)
        ? [
            field(
              'sourceAccountId',
              'Traditional source',
              conversion.sourceAccountId,
              (value) => editConversion('sourceAccountId', value),
              choices('traditional-'),
            ),
            field(
              'destinationAccountId',
              'Roth destination',
              conversion.destinationAccountId,
              (value) => editConversion('destinationAccountId', value),
              choices('roth-'),
            ),
          ]
        : []),
      ...(conversion.mode === 'fixed'
        ? [
            field(
              'amount',
              'Monthly conversion ($)',
              conversion.amount,
              (value) => editConversion('amount', value),
            ),
            field(
              'phaseId',
              'First conversion phase',
              conversion.phaseId,
              (value) => editConversion('phaseId', value),
              [
                { value: '', label: 'Choose a phase' },
                ...base.phases.map((phase) => ({
                  value: phase.id,
                  label: phase.label,
                })),
              ],
            ),
            field(
              'endPhaseId',
              'Last conversion phase (inclusive)',
              conversion.endPhaseId,
              (value) => editConversion('endPhaseId', value),
              [
                { value: '', label: 'Through end of plan' },
                ...base.phases.map((phase) => ({
                  value: phase.id,
                  label: phase.label,
                })),
              ],
            ),
          ]
        : []),
      ...(conversion.mode === 'bracket'
        ? [
            field(
              'startYear',
              'First conversion calendar year',
              conversion.startYear,
              (value) => editConversion('startYear', value),
            ),
            field(
              'endYear',
              'Last conversion calendar year',
              conversion.endYear,
              (value) => editConversion('endYear', value),
            ),
            field(
              'maximumRate',
              'Maximum ordinary bracket rate (%)',
              conversion.maximumRate,
              (value) => editConversion('maximumRate', value),
              undefined,
              true,
              'Enter 12 to fill through the 12% band. Uses the highest finite band at or below this rate in each year, including your future rule edits. This is not a cap on the effective tax rate: deduction phaseouts and gains stacking can increase tax.',
            ),
          ]
        : []),
    ],
    automatic: conversion.mode === 'bracket',
    taxesEnabled: base.taxes?.enabled ?? false,
  }
}
