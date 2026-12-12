import type {
  DatedDeduction,
  PlanBracketAssumptions,
  SeniorDeductionRule,
  TaxBracket,
  TaxRuleSet,
} from './bracketTypes'
import { filingStatuses } from './federalTaxRules'
import type { PlanInput, PlanIssue } from './types'
import { collection, integer, money, object, text } from './validation'

function year(value: unknown, path: string, errors: PlanIssue[]) {
  return integer(
    value,
    path,
    1,
    9999,
    'Enter a whole calendar year from 1 to 9999.',
    errors,
  )
}

function rate(
  value: unknown,
  path: string,
  errors: PlanIssue[],
): number | undefined {
  if (
    typeof value !== 'number' ||
    !Number.isFinite(value) ||
    value < 0 ||
    value >= 1 ||
    Math.abs(value * 10000 - Math.round(value * 10000)) > 1e-8
  ) {
    errors.push({
      path,
      message:
        'Enter 0 to less than 100%, in increments of 0.01 percentage points.',
    })
    return undefined
  }
  return value
}

function table(value: unknown, path: string, errors: PlanIssue[]) {
  const rows = collection<TaxBracket>(
    value,
    path,
    true,
    (value, path, issues) => {
      const row = object(value, path, ['upToCents', 'rate'], issues)
      if (!row) return undefined
      const upToCents =
        row.upToCents === null
          ? null
          : money(row.upToCents, `${path}.upToCents`, issues)
      const taxRate = rate(row.rate, `${path}.rate`, issues)
      if (upToCents === undefined || taxRate === undefined) return undefined
      return { upToCents, rate: taxRate }
    },
    errors,
  )
  let lower = 0
  let previousRate = 0
  rows?.forEach((row, index) => {
    if (
      (row.upToCents === null) !== (index === rows.length - 1) ||
      (row.upToCents !== null && row.upToCents <= lower)
    )
      errors.push({
        path: `${path}.${index}.upToCents`,
        message:
          'Use strictly increasing positive ceilings; only the final bracket must have no ceiling.',
      })
    if (row.rate < previousRate)
      errors.push({
        path: `${path}.${index}.rate`,
        message: 'Bracket rates must not decrease.',
      })
    lower = row.upToCents ?? lower
    previousRate = row.rate
  })
  return rows
}

function dates(start: number, end: number, path: string, errors: PlanIssue[]) {
  if (end < start)
    errors.push({
      path: `${path}.endYear`,
      message: 'Last active year must be on or after the first active year.',
    })
}

export function parseBrackets(
  value: unknown,
  schedule: PlanInput | undefined,
  errors: PlanIssue[],
): PlanBracketAssumptions | undefined {
  const path = 'taxes.brackets'
  const fields = object(
    value,
    path,
    ['rules', 'seniorDeduction', 'deductions'],
    errors,
  )
  if (!fields) return undefined
  const rules = collection<TaxRuleSet>(
    fields.rules,
    `${path}.rules`,
    true,
    (value, path, issues) => {
      const row = object(
        value,
        path,
        [
          'id',
          'label',
          'effectiveYear',
          'referenceYear',
          'filingStatus',
          'standardDeductionCents',
          'age65DeductionCents',
          'ordinaryBrackets',
          'preferentialBrackets',
          'otherOrdinaryIncomeCents',
          'otherPreferentialIncomeCents',
          'magiAdjustmentCents',
        ],
        issues,
      )
      if (!row) return undefined
      const id = text(row.id, `${path}.id`, issues)
      const label = text(row.label, `${path}.label`, issues)
      const effectiveYear = year(
        row.effectiveYear,
        `${path}.effectiveYear`,
        issues,
      )
      const referenceYear = year(
        row.referenceYear,
        `${path}.referenceYear`,
        issues,
      )
      const status = filingStatuses.find(
        (status) => status.value === row.filingStatus,
      )?.value
      if (!status)
        issues.push({
          path: `${path}.filingStatus`,
          message: 'Choose a supported filing status.',
        })
      const standardDeductionCents = money(
        row.standardDeductionCents,
        `${path}.standardDeductionCents`,
        issues,
      )
      const age65DeductionCents = money(
        row.age65DeductionCents,
        `${path}.age65DeductionCents`,
        issues,
      )
      const otherOrdinaryIncomeCents = money(
        row.otherOrdinaryIncomeCents,
        `${path}.otherOrdinaryIncomeCents`,
        issues,
      )
      const otherPreferentialIncomeCents = money(
        row.otherPreferentialIncomeCents,
        `${path}.otherPreferentialIncomeCents`,
        issues,
      )
      const magiAdjustmentCents = money(
        row.magiAdjustmentCents,
        `${path}.magiAdjustmentCents`,
        issues,
      )
      const ordinaryBrackets = table(
        row.ordinaryBrackets,
        `${path}.ordinaryBrackets`,
        issues,
      )
      const preferentialBrackets = table(
        row.preferentialBrackets,
        `${path}.preferentialBrackets`,
        issues,
      )
      if (
        schedule &&
        status &&
        status !== 'married-joint' &&
        schedule.partnerAgeMonths !== null
      )
        issues.push({
          path: `${path}.filingStatus`,
          message:
            'Nonjoint bracket estimates support one taxpayer only. Use a plan without a partner rather than combining two separate tax returns.',
        })
      if (
        schedule &&
        status === 'married-joint' &&
        schedule.partnerAgeMonths === null
      )
        issues.push({
          path: `${path}.filingStatus`,
          message: 'Add a partner and their age for a joint-return estimate.',
        })
      if (
        id === undefined ||
        label === undefined ||
        effectiveYear === undefined ||
        referenceYear === undefined ||
        !status ||
        standardDeductionCents === undefined ||
        age65DeductionCents === undefined ||
        otherOrdinaryIncomeCents === undefined ||
        otherPreferentialIncomeCents === undefined ||
        magiAdjustmentCents === undefined ||
        !ordinaryBrackets ||
        !preferentialBrackets
      )
        return undefined
      return {
        id,
        label,
        effectiveYear,
        referenceYear,
        filingStatus: status,
        standardDeductionCents,
        age65DeductionCents,
        otherOrdinaryIncomeCents,
        otherPreferentialIncomeCents,
        magiAdjustmentCents,
        ordinaryBrackets,
        preferentialBrackets,
      }
    },
    errors,
  )
  const ids = new Set<string>()
  const years = new Set<number>()
  rules?.forEach((rule, index) => {
    if (ids.has(rule.id) || years.has(rule.effectiveYear))
      errors.push({
        path: `${path}.rules.${index}.effectiveYear`,
        message: 'Rules need unique IDs and unique effective years.',
      })
    ids.add(rule.id)
    years.add(rule.effectiveYear)
  })
  if (
    schedule &&
    rules &&
    !rules.some(
      (rule) => rule.effectiveYear <= Number(schedule.startMonth.slice(0, 4)),
    )
  )
    errors.push({
      path: `${path}.rules`,
      message:
        'Provide a rule effective on or before the plan start year. Historical rules are never inferred.',
    })
  const senior = object(
    fields.seniorDeduction,
    `${path}.seniorDeduction`,
    [
      'startYear',
      'endYear',
      'amountPerPersonCents',
      'singlePhaseoutCents',
      'jointPhaseoutCents',
      'phaseoutRate',
    ],
    errors,
  )
  let seniorDeduction: SeniorDeductionRule | undefined
  if (senior) {
    const p = `${path}.seniorDeduction`
    const startYear = year(senior.startYear, `${p}.startYear`, errors)
    const endYear = year(senior.endYear, `${p}.endYear`, errors)
    const amountPerPersonCents = money(
      senior.amountPerPersonCents,
      `${p}.amountPerPersonCents`,
      errors,
    )
    const singlePhaseoutCents = money(
      senior.singlePhaseoutCents,
      `${p}.singlePhaseoutCents`,
      errors,
    )
    const jointPhaseoutCents = money(
      senior.jointPhaseoutCents,
      `${p}.jointPhaseoutCents`,
      errors,
    )
    const phaseoutRate = rate(senior.phaseoutRate, `${p}.phaseoutRate`, errors)
    if (
      startYear !== undefined &&
      endYear !== undefined &&
      amountPerPersonCents !== undefined &&
      singlePhaseoutCents !== undefined &&
      jointPhaseoutCents !== undefined &&
      phaseoutRate !== undefined
    ) {
      dates(startYear, endYear, p, errors)
      seniorDeduction = {
        startYear,
        endYear,
        amountPerPersonCents,
        singlePhaseoutCents,
        jointPhaseoutCents,
        phaseoutRate,
      }
      rules?.forEach((rule, index) => {
        const maximumOrdinary = rule.ordinaryBrackets.at(-1)?.rate ?? 0
        const maximumPreferred = rule.preferentialBrackets.at(-1)?.rate ?? 0
        // Keep net withdrawals monotone even with two phaseouts and gain displacement.
        if ((maximumOrdinary + maximumPreferred) * (1 + 2 * phaseoutRate) >= 1)
          errors.push({
            path: `${path}.rules.${index}.ordinaryBrackets`,
            message:
              'Combined bracket rates and senior phaseout are too high for reliable tax-funding calculations. Their maximum combined marginal effect must remain below 100%.',
          })
      })
    }
  }
  const deductionIds = new Set<string>()
  const deductions = collection<DatedDeduction>(
    fields.deductions,
    `${path}.deductions`,
    false,
    (value, path, issues) => {
      const row = object(
        value,
        path,
        ['id', 'label', 'startYear', 'endYear', 'amountCents'],
        issues,
      )
      if (!row) return undefined
      const id = text(row.id, `${path}.id`, issues)
      const label = text(row.label, `${path}.label`, issues)
      const startYear = year(row.startYear, `${path}.startYear`, issues)
      const endYear = year(row.endYear, `${path}.endYear`, issues)
      const amountCents = money(row.amountCents, `${path}.amountCents`, issues)
      if (
        id === undefined ||
        label === undefined ||
        startYear === undefined ||
        endYear === undefined ||
        amountCents === undefined
      )
        return undefined
      if (deductionIds.has(id))
        issues.push({
          path: `${path}.id`,
          message: 'Deduction IDs must be unique.',
        })
      deductionIds.add(id)
      dates(startYear, endYear, path, issues)
      return { id, label, startYear, endYear, amountCents }
    },
    errors,
  )
  if (!rules || !seniorDeduction || !deductions) return undefined
  return { rules, seniorDeduction, deductions }
}
