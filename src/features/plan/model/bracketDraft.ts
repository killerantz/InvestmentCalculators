import {
  federal2026Assumptions,
  federal2026Rule,
  type FilingStatus,
  type PlanIssue,
  type TaxRuleSet,
} from '../../../domain/plan'
import { parseMoney, parsePercentage } from '../../../shared/numbers'

export type TaxBracketDraft = { upTo: string; rate: string }
export type TaxRuleDraft = {
  id: string
  label: string
  effectiveYear: string
  referenceYear: string
  filingStatus: FilingStatus
  standardDeduction: string
  age65Deduction: string
  otherOrdinaryIncome: string
  otherPreferentialIncome: string
  magiAdjustment: string
  ordinaryBrackets: TaxBracketDraft[]
  preferentialBrackets: TaxBracketDraft[]
}
export type DeductionDraft = {
  id: string
  label: string
  startYear: string
  endYear: string
  amount: string
}
export type BracketDraft = {
  rules: TaxRuleDraft[]
  seniorDeduction: {
    startYear: string
    endYear: string
    amountPerPerson: string
    singlePhaseout: string
    jointPhaseout: string
    phaseoutRate: string
  }
  deductions: DeductionDraft[]
}

export function ruleDraft(rule: TaxRuleSet): TaxRuleDraft {
  const table = (rows: TaxRuleSet['ordinaryBrackets']) =>
    rows.map((row) => ({
      upTo: row.upToCents === null ? '' : String(row.upToCents / 100),
      rate: String(row.rate * 100),
    }))
  return {
    id: rule.id,
    label: rule.label,
    effectiveYear: String(rule.effectiveYear),
    referenceYear: String(rule.referenceYear),
    filingStatus: rule.filingStatus,
    standardDeduction: String(rule.standardDeductionCents / 100),
    age65Deduction: String(rule.age65DeductionCents / 100),
    otherOrdinaryIncome: String(rule.otherOrdinaryIncomeCents / 100),
    otherPreferentialIncome: String(rule.otherPreferentialIncomeCents / 100),
    magiAdjustment: String(rule.magiAdjustmentCents / 100),
    ordinaryBrackets: table(rule.ordinaryBrackets),
    preferentialBrackets: table(rule.preferentialBrackets),
  }
}

export function newBracketDraft(status: FilingStatus = 'single'): BracketDraft {
  const initial = federal2026Assumptions(status)
  const senior = initial.seniorDeduction
  return {
    rules: initial.rules.map(ruleDraft),
    seniorDeduction: {
      startYear: String(senior.startYear),
      endYear: String(senior.endYear),
      amountPerPerson: String(senior.amountPerPersonCents / 100),
      singlePhaseout: String(senior.singlePhaseoutCents / 100),
      jointPhaseout: String(senior.jointPhaseoutCents / 100),
      phaseoutRate: String(senior.phaseoutRate * 100),
    },
    deductions: [],
  }
}

export function changeRuleStatus(
  rule: TaxRuleDraft,
  status: FilingStatus,
): void {
  const preset = ruleDraft(federal2026Rule(status))
  rule.filingStatus = status
  rule.referenceYear = preset.referenceYear
  rule.standardDeduction = preset.standardDeduction
  rule.age65Deduction = preset.age65Deduction
  rule.ordinaryBrackets = preset.ordinaryBrackets
  rule.preferentialBrackets = preset.preferentialBrackets
}

export function parseBracketDraft(draft: BracketDraft, errors: PlanIssue[]) {
  function number(
    value: string,
    path: string,
    kind: 'money' | 'rate' | 'year',
  ) {
    if (kind === 'year') {
      if (/^\d+$/.test(value.trim()) && Number.isSafeInteger(Number(value)))
        return Number(value)
      errors.push({ path, message: 'Enter a whole calendar year.' })
      return undefined
    }
    const parsed = kind === 'money' ? parseMoney(value) : parsePercentage(value)
    if (parsed.ok) return parsed.value
    errors.push({ path, message: parsed.error })
    return undefined
  }
  const rules = draft.rules.map((rule, index) => {
    const p = `taxes.brackets.rules.${index}`
    const table = (key: 'ordinaryBrackets' | 'preferentialBrackets') =>
      rule[key].map((row, i) => ({
        upToCents:
          row.upTo.trim() === ''
            ? null
            : number(row.upTo, `${p}.${key}.${i}.upToCents`, 'money'),
        rate: number(row.rate, `${p}.${key}.${i}.rate`, 'rate'),
      }))
    return {
      id: rule.id,
      label: rule.label.trim(),
      filingStatus: rule.filingStatus,
      effectiveYear: number(rule.effectiveYear, `${p}.effectiveYear`, 'year'),
      referenceYear: number(rule.referenceYear, `${p}.referenceYear`, 'year'),
      standardDeductionCents: number(
        rule.standardDeduction,
        `${p}.standardDeductionCents`,
        'money',
      ),
      age65DeductionCents: number(
        rule.age65Deduction,
        `${p}.age65DeductionCents`,
        'money',
      ),
      otherOrdinaryIncomeCents: number(
        rule.otherOrdinaryIncome,
        `${p}.otherOrdinaryIncomeCents`,
        'money',
      ),
      otherPreferentialIncomeCents: number(
        rule.otherPreferentialIncome,
        `${p}.otherPreferentialIncomeCents`,
        'money',
      ),
      magiAdjustmentCents: number(
        rule.magiAdjustment,
        `${p}.magiAdjustmentCents`,
        'money',
      ),
      ordinaryBrackets: table('ordinaryBrackets'),
      preferentialBrackets: table('preferentialBrackets'),
    }
  })
  const senior = draft.seniorDeduction
  const p = 'taxes.brackets.seniorDeduction'
  return {
    rules,
    seniorDeduction: {
      startYear: number(senior.startYear, `${p}.startYear`, 'year'),
      endYear: number(senior.endYear, `${p}.endYear`, 'year'),
      amountPerPersonCents: number(
        senior.amountPerPerson,
        `${p}.amountPerPersonCents`,
        'money',
      ),
      singlePhaseoutCents: number(
        senior.singlePhaseout,
        `${p}.singlePhaseoutCents`,
        'money',
      ),
      jointPhaseoutCents: number(
        senior.jointPhaseout,
        `${p}.jointPhaseoutCents`,
        'money',
      ),
      phaseoutRate: number(senior.phaseoutRate, `${p}.phaseoutRate`, 'rate'),
    },
    deductions: draft.deductions.map((deduction, index) => {
      const p = `taxes.brackets.deductions.${index}`
      return {
        id: deduction.id,
        label: deduction.label.trim(),
        startYear: number(deduction.startYear, `${p}.startYear`, 'year'),
        endYear: number(deduction.endYear, `${p}.endYear`, 'year'),
        amountCents: number(deduction.amount, `${p}.amountCents`, 'money'),
      }
    }),
  }
}

export function nextDraftId(
  items: readonly { id: string }[],
  prefix: string,
): string {
  let index = 1
  while (items.some((item) => item.id === `${prefix}-${index}`)) index++
  return `${prefix}-${index}`
}
