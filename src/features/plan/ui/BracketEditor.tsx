import { Button, Notice, Panel, Row, Stack, Text } from '@ui'
import type { BracketEditorModel } from '../model/bracketEditor'
import { Fields } from './Fields'

export function BracketEditor({ model }: { model: BracketEditorModel }) {
  return (
    <Stack>
      <Notice>
        U.S. federal planning estimate for one tax return. Starting amounts use
        IRS Revenue Procedure 2025-32 for 2026. Amounts stay fixed in later
        years until a dated replacement takes effect; no automatic inflation
        indexing. Editing a rule makes it your assumption, not a verified
        tax-law update.
      </Notice>
      <Text>
        Annual deductions are available from the first modeled month of each
        calendar year, even for partial years. Taxes accrue as taxable activity
        fills brackets, not as payroll withholding or estimated-payment
        deadlines. Include outside income to reserve bracket space, but do not
        enter modeled income twice.
      </Text>
      {model.error && <Notice tone="error">{model.error}</Notice>}
      {model.rules.map((rule) => (
        <Panel key={rule.id} title={rule.label} icon="calculator">
          <Fields fields={rule.fields} />
          {rule.tables.map((table) => (
            <Panel key={table.id} title={table.label} icon="calculator">
              <Text>
                Each limit is a cumulative taxable-income ceiling. The final
                band has no upper limit. Qualified dividends and assumed
                long-term gains stack above ordinary taxable income.
              </Text>
              {table.rows.map((row) => (
                <Stack key={row.id}>
                  <Fields fields={row.fields} />
                  {row.removable && (
                    <Button onClick={row.remove}>
                      Remove {row.label.toLowerCase()}
                    </Button>
                  )}
                </Stack>
              ))}
              <Button onClick={table.add}>Add bracket band</Button>
            </Panel>
          ))}
          <Button disabled={model.rules.length === 1} onClick={rule.remove}>
            Remove tax rule
          </Button>
        </Panel>
      ))}
      <Button onClick={model.addRule}>
        Duplicate latest rule for a future year
      </Button>
      <Panel title="Automatic enhanced senior deduction" icon="calculator">
        <Text>
          Separate from the age-65 addition to the standard deduction. The
          starting rule provides up to $6,000 per eligible person through 2028,
          reduced by 6% of income above the threshold for each person.
          Conversions and withdrawals can reduce this deduction.
        </Text>
        <Text muted>
          Ages use December on the monthly household timeline, not exact birth
          dates. Joint returns may include both people; married filing
          separately is excluded. Other eligibility requirements, including
          valid Social Security numbers, are assumed. No identifying numbers are
          collected.
        </Text>
        <Fields fields={model.seniorFields} />
      </Panel>
      <Panel title="Additional dated deduction assumptions" icon="calculator">
        <Text>
          Use only for additional deductions not already included above. These
          entered amounts have dates but no automatic eligibility checks or
          income phaseouts.
        </Text>
        {model.deductions.map((deduction) => (
          <Panel key={deduction.id} title={deduction.label} icon="calculator">
            <Fields fields={deduction.fields} />
            <Button onClick={deduction.remove}>Remove deduction</Button>
          </Panel>
        ))}
        <Row>
          <Button onClick={model.addDeduction}>Add dated deduction</Button>
        </Row>
      </Panel>
    </Stack>
  )
}
