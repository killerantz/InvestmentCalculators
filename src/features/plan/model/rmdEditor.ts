import type { PlanIssue } from '../../../domain/plan'
import type { PlanDraft } from './draft'
import { editorField, type EditorField } from './editorFields'
import {
  newRmdDraft,
  rmdAccountDraft,
  rmdAccounts,
  type RmdDraft,
} from './rmdDraft'

export function rmdEditor(
  plan: PlanDraft,
  update: (edit: (draft: PlanDraft) => void) => void,
  errors: readonly PlanIssue[],
  showFactors: boolean,
  setShowFactors: (value: boolean) => void,
) {
  const config = plan.rmd ?? newRmdDraft()
  function edit(change: (config: RmdDraft) => void) {
    update((draft) => {
      draft.rmd ??= newRmdDraft()
      change(draft.rmd)
    })
  }
  function field(
    path: string,
    label: string,
    value: string,
    onChange: (value: string) => void,
    help: string,
  ): EditorField {
    const error = errors
      .filter((issue) => issue.path === path)
      .map((issue) => issue.message)
      .join(' ')
    return {
      ...editorField(path, label, value, onChange),
      help,
      ...(error ? { error } : {}),
    }
  }
  return {
    showFactors,
    setShowFactors,
    enabled: config.enabled,
    toggle: (enabled: boolean) =>
      edit((config) => {
        config.enabled = enabled
      }),
    error: errors
      .filter(
        (issue) =>
          issue.path === 'rmd.accounts' || issue.path.startsWith('rmd.factors'),
      )
      .map((issue) => issue.message)
      .join(' '),
    accounts: rmdAccounts(plan).map((account, index) => {
      const settings = rmdAccountDraft(plan, account.id)
      const path = `rmd.accounts.${index}`
      return {
        id: account.id,
        label: account.label,
        fields: [
          field(
            `${path}.startAge`,
            'RMD starting age (years)',
            settings.startAge,
            (value) =>
              edit((config) => {
                config.accounts[account.id] ??= { ...settings }
                config.accounts[account.id]!.startAge = value
              }),
            'Enter the age appropriate to this owner and your assumptions. Age 73 applies to many current retirees; 75 applies to people born in 1960 or later. No birth-date eligibility is inferred. This model supports ages 72-120 and takes the first RMD in that year, without an April deferral.',
          ),
          field(
            `${path}.priorYearEndBalanceCents`,
            'Prior December 31 balance ($)',
            account.priorYearEndBalance ?? '',
            (value) =>
              update((draft) => {
                const target = draft.accounts.find(
                  (item) => item.id === account.id,
                )
                if (!target)
                  throw new Error('Missing RMD account being edited.')
                target.priorYearEndBalance = value
              }),
            'Required only if this account is RMD-eligible in the first calendar year. Use the actual preceding December 31 balance, not the current starting balance. Later years use calculated December balances. Shared with percentage-transfer assumptions.',
          ),
          field(
            `${path}.priorDistributionsCents`,
            'Qualifying withdrawals before plan start, in the same year ($)',
            settings.priorDistributions,
            (value) =>
              edit((config) => {
                config.accounts[account.id] ??= { ...settings }
                config.accounts[account.id]!.priorDistributions = value
              }),
            'Defaults to 0; review for a midyear start. Exclude Roth conversions and rollovers. These funds must already be reflected in starting balances; they do not add cash or tax again. Include their taxable income in outside income when using brackets. January starts require 0.',
          ),
        ],
      }
    }),
    factorFields: config.factors.map((row, index) =>
      field(
        `rmd.factors.${index}.divisor`,
        `Distribution divisor: age ${row.age}${row.age === '120' ? '+' : ''}`,
        row.divisor,
        (value) =>
          edit((config) => {
            config.factors[index]!.divisor = value
          }),
        'Annual requirement equals the prior December 31 balance divided by this number. For example, $265,000 / 26.5 = $10,000. Editing changes this assumption for every modeled year at this age, not just future years.',
      ),
    ),
  }
}
export type RmdEditorModel = ReturnType<typeof rmdEditor>
