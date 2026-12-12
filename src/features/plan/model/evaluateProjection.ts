import {
  runPlanProjection,
  type PlanIssue,
  type AutomaticConversion,
  type ReturnPeriod,
} from '../../../domain/plan'
import {
  parseMoney,
  parsePercentage,
  type ParsedNumber,
} from '../../../shared/numbers'
import type { PlanDraft } from './draft'
import { parsePlanDraft } from './evaluate'
import { financeDraft } from './financeDraft'
import { parseTaxDraft } from './taxDraft'
import { parseExpenseDrafts } from './expenseEditor'
import { parseRmdDraft } from './rmdDraft'

export function evaluateProjection(
  draft: PlanDraft,
  automaticConversion?: AutomaticConversion,
  returnPath?: readonly ReturnPeriod[],
) {
  const schedule = parsePlanDraft(draft)
  if (!schedule.ok) return schedule
  const errors: PlanIssue[] = []
  const finance = financeDraft(draft)
  for (const [index, transfer] of (finance.transfers ?? []).entries())
    if (transfer.label !== undefined && !transfer.label.trim())
      errors.push({
        path: `transfers.${index}.label`,
        message: 'Enter a transfer name.',
      })
  function parsed(value: ParsedNumber, path: string) {
    if (value.ok) return value.value
    errors.push({ path, message: value.error })
    return undefined
  }
  const incomes = finance.incomes.map((income, index) => {
    const path = `incomes.${index}`
    const years = Number(income.years)
    const months = Number(income.months)
    if (
      !/^\d+$/.test(income.years.trim()) ||
      !/^\d+$/.test(income.months.trim()) ||
      !Number.isSafeInteger(years * 12 + months) ||
      months > 11
    )
      errors.push({
        path: `${path}.startAgeMonths`,
        message: 'Enter whole age years and additional months from 0 to 11.',
      })
    return {
      id: income.id,
      label: income.label.trim(),
      kind: income.kind,
      person: income.person,
      startAgeMonths: years * 12 + months,
      monthlyAmountCents: parsed(
        parseMoney(income.amount),
        `${path}.monthlyAmountCents`,
      ),
      annualIncreaseRate: parsed(
        parsePercentage(income.increase),
        `${path}.annualIncreaseRate`,
      ),
    }
  })
  const input = {
    ...(returnPath ? { returnPath } : {}),
    ...(draft.rmd?.enabled ? { rmd: parseRmdDraft(draft, errors) } : {}),
    ...(automaticConversion ? { automaticConversion } : {}),
    ...(draft.taxes?.enabled ? { taxes: parseTaxDraft(draft, errors) } : {}),
    schedule: schedule.input,
    incomes,
    expenses: parseExpenseDrafts(draft, errors),
    annualSpendingIncreaseRate: parsed(
      parsePercentage(finance.spendingIncrease ?? '0'),
      'annualSpendingIncreaseRate',
    ),
    transfers: (finance.transfers ?? []).map((transfer, index) => ({
      id: transfer.id,
      phaseId: transfer.phaseId,
      ...(transfer.endPhaseId === undefined
        ? {}
        : { endPhaseId: transfer.endPhaseId }),
      kind: transfer.kind,
      sourceAccountId: transfer.sourceAccountId,
      destinationAccountId: transfer.destinationAccountId,
      amountKind: transfer.amountKind ?? 'monthly-dollars',
      ...(transfer.amountKind === 'annual-percentage'
        ? {
            annualRate: parsed(
              parsePercentage(transfer.annualPercentage ?? ''),
              `transfers.${index}.annualRate`,
            ),
          }
        : {
            monthlyAmountCents: parsed(
              parseMoney(transfer.amount),
              `transfers.${index}.monthlyAmountCents`,
            ),
          }),
    })),
    cashAccountId: finance.cashAccountId,
    monthlySpendingCents: parsed(
      parseMoney(finance.spending),
      'monthlySpendingCents',
    ),
    annualInflationRate: parsed(
      parsePercentage(finance.inflation),
      'annualInflationRate',
    ),
    withdrawalOrder: finance.withdrawalOrder,
    phaseChanges: draft.phases.flatMap((phase, index) => {
      const flow = phase.cashFlow
      if (
        !flow ||
        (flow.spending === null &&
          flow.withdrawalOrder === null &&
          flow.spendingIncrease == null)
      )
        return []
      return [
        {
          phaseId: phase.id,
          ...(flow.spendingIncrease == null
            ? {}
            : {
                annualSpendingIncreaseRate: parsed(
                  parsePercentage(flow.spendingIncrease),
                  `phases.${index}.cashFlow.annualSpendingIncreaseRate`,
                ),
              }),
          ...(flow.spending === null
            ? {}
            : {
                monthlySpendingCents: parsed(
                  parseMoney(flow.spending),
                  `phases.${index}.cashFlow.monthlySpendingCents`,
                ),
              }),
          ...(flow.withdrawalOrder === null
            ? {}
            : { withdrawalOrder: flow.withdrawalOrder }),
        },
      ]
    }),
  }
  return errors.length
    ? { ok: false as const, errors }
    : runPlanProjection(input)
}
