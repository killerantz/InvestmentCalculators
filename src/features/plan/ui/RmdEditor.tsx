import { CheckboxField, Notice, Panel, Stack, Text } from '@ui'
import type { RmdEditorModel } from '../model/rmdEditor'
import { Fields } from './Fields'

export function RmdEditor({ model }: { model: RmdEditorModel }) {
  return (
    <Panel title="Required minimum distributions (optional)" icon="calculator">
      <CheckboxField
        label="Include required minimum distributions (RMDs)"
        checked={model.enabled}
        onChange={model.toggle}
      />
      {model.enabled ? (
        <Stack>
          <Notice>
            Owner-held traditional IRAs and 401(k)s only. Each account meets its
            own requirement; no cross-account IRA aggregation. Ages use the
            owner&apos;s December age on the monthly timeline, not exact birth
            dates. Roth accounts are excluded. Starting ages must be entered.
          </Notice>
          <Text>
            Scheduled spending withdrawals, automatic spending/tax withdrawals,
            and transfers to cash or brokerage count toward the annual amount.
            Roth conversions and retirement rollovers do not. Any remaining
            amount is taken before the first conversion or retirement rollover
            from that account, or in December. RMDs are taken even when an
            account is excluded from the spending or tax-payment order.
          </Text>
          <Text>
            Additional withdrawals fund taxes and spending; unused money goes to
            the existing surplus-cash destination. Taxes are estimated only if
            enabled below. Years ending before December retain a remaining
            requirement rather than forcing an early withdrawal.
          </Text>
          <Text muted>
            Planning assumptions, not an eligibility check. No inherited
            accounts, younger-spouse tables, first-year April deferral,
            still-working exception, charitable distributions, historical
            waivers, or penalty calculations. Do not use this model for those
            cases.
          </Text>
          {model.error && <Notice tone="error">{model.error}</Notice>}
          {model.accounts.length === 0 && (
            <Text>No traditional IRA or 401(k) accounts in this plan.</Text>
          )}
          {model.accounts.map((account) => (
            <Panel
              key={account.id}
              title={`${account.label}: RMD assumptions`}
              icon="calculator"
            >
              <Fields fields={account.fields} />
            </Panel>
          ))}
          <Panel title="Editable Uniform Lifetime Table" icon="calculator">
            <Text>
              Starting factors are from IRS Publication 590-B, Appendix B
              (Uniform Lifetime Table, effective 2022). Changes apply across the
              whole projection and all strategies; they are your assumptions,
              not verified tax-law updates. Age 120&apos;s divisor applies to
              all later ages.
            </Text>
            <CheckboxField
              label="Show and edit distribution divisors"
              checked={model.showFactors}
              onChange={model.setShowFactors}
            />
            {model.showFactors && <Fields fields={model.factorFields} />}
          </Panel>
        </Stack>
      ) : (
        <Text muted>
          RMDs are off. Enabling this layer preserves the existing life-phase
          structure; turning it off retains your entries.
        </Text>
      )}
    </Panel>
  )
}
