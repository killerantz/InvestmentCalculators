import { DataTable, Notice, Panel } from '@ui'
import type { goalResultsView } from '../model/goalDraft'

export function GoalResults({
  model,
}: {
  model: ReturnType<typeof goalResultsView>
}) {
  if (model.rows.length === 0) return null
  return (
    <Panel title="Goal assessments" icon="calculator">
      <Notice>
        Meeting a target under these assumptions is not a forecast or a
        probability of success. Check unmet spending and unpaid taxes alongside
        goals. Balances reflect modeled cash flows and tax payments, but do not
        subtract unpaid tax, future withdrawal taxes or estate costs.
        Traditional, brokerage and Roth balances are not tax-equivalent. Goals
        use nominal dollars even when a chart is shown in today&apos;s dollars.
      </Notice>
      <DataTable {...model} />
    </Panel>
  )
}
