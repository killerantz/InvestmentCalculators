import type { PlanDraft } from './draft'
import { financeDraft } from './financeDraft'
import { parsePercentage } from '../../../shared/numbers'
import type {
  AutomaticConversion,
  PlanIssue,
  ReturnPeriod,
} from '../../../domain/plan'
import { evaluateProjection } from './evaluateProjection'

export type StrategyDraft = {
  id: string
  label: string
  /** null keeps the shared plan's initial and phase orders. */
  withdrawalOrder: string[] | null
  taxOrder: 'shared' | 'spending' | string[]
  phaseOrders: Record<string, { withdrawal?: string[]; tax?: string[] | null }>
  conversion: {
    mode: 'shared' | 'none' | 'fixed' | 'bracket'
    sourceAccountId: string
    destinationAccountId: string
    amount: string
    phaseId: string
    endPhaseId: string
    startYear: string
    endYear: string
    maximumRate: string
  }
}

export function newStrategy(plan: PlanDraft, id: string): StrategyDraft {
  return {
    id,
    label: `Strategy ${(plan.strategies?.length ?? 0) + 1}`,
    withdrawalOrder: null,
    taxOrder: 'shared',
    phaseOrders: {},
    conversion: {
      mode: 'shared',
      sourceAccountId:
        plan.accounts.find((account) => account.kind.startsWith('traditional-'))
          ?.id ?? '',
      destinationAccountId:
        plan.accounts.find((account) => account.kind.startsWith('roth-'))?.id ??
        '',
      amount: '0',
      phaseId: plan.phases[0]?.id ?? '',
      endPhaseId: '',
      startYear: plan.startMonth.slice(0, 4),
      endYear: String(Number(plan.startMonth.slice(0, 4)) + 9),
      maximumRate: '12',
    },
  }
}

/** Rebuild from the current shared plan; strategy drafts never contain account assumptions. */
export function strategyPlan(
  base: PlanDraft,
  strategy: StrategyDraft,
): PlanDraft {
  const plan = structuredClone(base)
  delete plan.strategies
  plan.label = strategy.label
  plan.finance ??= financeDraft(plan)
  if (strategy.withdrawalOrder !== null)
    plan.finance.withdrawalOrder = [...strategy.withdrawalOrder]
  if (plan.taxes && strategy.taxOrder !== 'shared') {
    if (strategy.taxOrder === 'spending') delete plan.taxes.paymentOrder
    else plan.taxes.paymentOrder = [...strategy.taxOrder]
    for (const phase of Object.values(plan.taxes.phaseRates))
      delete phase.paymentOrder
  }
  for (const phase of plan.phases) {
    const override = strategy.phaseOrders[phase.id]
    if (
      strategy.withdrawalOrder !== null ||
      override?.withdrawal !== undefined
    ) {
      phase.cashFlow ??= { spending: null, withdrawalOrder: null }
      phase.cashFlow.withdrawalOrder = override?.withdrawal
        ? [...override.withdrawal]
        : null
    }
    if (plan.taxes && override?.tax !== undefined) {
      plan.taxes.phaseRates[phase.id] ??= {}
      plan.taxes.phaseRates[phase.id]!.paymentOrder =
        override.tax === null ? null : [...override.tax]
    }
  }
  const conversion = strategy.conversion
  if (conversion.mode !== 'shared') {
    plan.finance.transfers = (plan.finance.transfers ?? []).filter(
      (transfer) => transfer.kind !== 'roth-conversion',
    )
    if (conversion.mode === 'fixed')
      plan.finance.transfers.push({
        id: `strategy-conversion-${strategy.id}`,
        label: 'Strategy Roth conversion',
        kind: 'roth-conversion',
        sourceAccountId: conversion.sourceAccountId,
        destinationAccountId: conversion.destinationAccountId,
        phaseId: conversion.phaseId,
        endPhaseId: conversion.endPhaseId || null,
        amount: conversion.amount,
      })
  }
  return plan
}

export function evaluateStrategy(
  base: PlanDraft,
  strategy: StrategyDraft,
  returnPath?: readonly ReturnPeriod[],
) {
  const plan = strategyPlan(base, strategy)
  const errors: PlanIssue[] = []
  if (!strategy.label.trim())
    errors.push({ path: 'label', message: 'Enter a strategy name.' })
  let automatic: AutomaticConversion | undefined
  if (strategy.conversion.mode === 'bracket') {
    const {
      startYear,
      endYear,
      maximumRate,
      sourceAccountId,
      destinationAccountId,
    } = strategy.conversion
    const rate = parsePercentage(maximumRate)
    for (const [key, value] of [
      ['startYear', startYear],
      ['endYear', endYear],
    ] as const)
      if (!/^\d+$/.test(value.trim()))
        errors.push({
          path: `automaticConversion.${key}`,
          message: 'Enter a whole calendar year.',
        })
    if (!rate.ok)
      errors.push({
        path: 'automaticConversion.maximumRate',
        message: rate.error,
      })
    else
      automatic = {
        sourceAccountId,
        destinationAccountId,
        startYear: Number(startYear),
        endYear: Number(endYear),
        maximumRate: rate.value,
      }
  }
  return errors.length
    ? { ok: false as const, errors }
    : evaluateProjection(plan, automatic, returnPath)
}
