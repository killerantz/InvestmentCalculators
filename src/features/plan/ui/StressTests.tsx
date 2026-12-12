import {
  Button,
  CheckboxField,
  ComparisonChart,
  DataTable,
  Heading,
  Notice,
  Panel,
  Row,
  SelectionControl,
  Stack,
  Text,
} from '@ui'
import type { StressTestsModel } from '../model/useStressTests'
import { Fields } from './Fields'
import { PlanReport } from './PlanReport'
import { GoalResults } from './GoalResults'

export function StressTests({ model }: { model: StressTestsModel }) {
  return (
    <Stack>
      <Heading level={2}>Stress tests</Heading>
      <Notice>
        Deterministic what-if scenarios, not forecasts or probabilities. Each
        case compares the original base and all withdrawal/conversion strategies
        with the same strategies under stress. Cases are independent, not
        stacked. Your original plan is unchanged. Save active plan to keep these
        scenarios and unfinished expense ideas.
      </Notice>
      <Row>
        {model.addButtons.map((item) => (
          <Button key={item.value} onClick={item.add}>
            Add {item.label.toLowerCase()}
          </Button>
        ))}
      </Row>
      {model.options.length > 0 && (
        <Stack>
          <SelectionControl
            label="Active stress scenario"
            value={model.selected}
            options={model.options}
            onChange={model.select}
          />
          <Fields fields={model.fields} />
          {model.kind === 'downturn' && (
            <Panel title="Accounts affected by return stress" icon="calculator">
              <Text>
                New scenarios initially exclude savings/cash. Review the
                selection: retirement account types do not reveal their actual
                stock/bond mix. Every selected account receives the entered
                total-return path. Later-added accounts are not automatically
                included.
              </Text>
              {model.accounts.map((account) => (
                <CheckboxField
                  key={account.id}
                  label={account.label}
                  checked={account.checked}
                  onChange={account.toggle}
                />
              ))}
              {model.missingAccounts.length > 0 && (
                <Notice tone="error">
                  Some selected accounts were removed. Review the remaining
                  selection.
                  <Button onClick={model.clearMissing}>
                    Clear removed account references
                  </Button>
                </Notice>
              )}
            </Panel>
          )}
          {model.kind === 'inflation' && (
            <Text>
              Income increases and individually scheduled expenses stay
              unchanged. This tests higher baseline spending and lower
              purchasing power without assuming automatic raises or tax-bracket
              indexing.
            </Text>
          )}
          {model.kind === 'longevity' && (
            <Text>
              Check conversion end dates and expense stop ages before
              interpreting the extension. Compare assets at the original end
              date separately from the extended final balance; longer scenarios
              include more spending, growth, and taxes.
            </Text>
          )}
          {model.kind === 'expense' && (
            <Panel title="Potential large expenses" icon="calculator">
              <Text>
                Collect costs that might disrupt the plan. Homeowners may
                consider a roof, HVAC, fence, appliances, plumbing or exterior
                repairs. Other possibilities include vehicles, moving,
                accessibility, family support, insurance deductibles and pet
                emergencies. No prices or likelihoods are assumed. Uncheck an
                item to retain the idea without charging it.
              </Text>
              <SelectionControl
                label="Expense idea"
                value={model.expenseIdea}
                options={model.expenseIdeas}
                onChange={model.setExpenseIdea}
              />
              <Button onClick={model.addExpense}>Add potential expense</Button>
              {model.expenses.map((expense) => (
                <Panel key={expense.id} title={expense.label} icon="calculator">
                  <CheckboxField
                    label={`Include ${expense.label} in this stress case`}
                    checked={expense.enabled}
                    onChange={expense.toggle}
                  />
                  <Fields fields={expense.fields} />
                  <Button onClick={expense.remove}>
                    Remove {expense.label}
                  </Button>
                </Panel>
              ))}
            </Panel>
          )}
          <Row>
            <Button onClick={model.duplicate}>Duplicate stress scenario</Button>
            <Button onClick={model.remove}>Remove stress scenario</Button>
            <Button appearance="primary" onClick={model.calculate}>
              Calculate stress comparison
            </Button>
          </Row>
        </Stack>
      )}
      {model.stale && (
        <Notice>
          Inputs or the selected scenario changed. Calculate again; old results
          are hidden.
        </Notice>
      )}
      {model.errors.length > 0 && (
        <Notice tone="error">
          <Stack>
            <Text emphasis>Correct these issues before comparing</Text>
            {model.errors.map((error, index) => (
              <Text key={index}>{error}</Text>
            ))}
          </Stack>
        </Notice>
      )}
      {model.view && (
        <Stack>
          <Notice>
            Check unmet spending and unpaid taxes, not only ending assets. No
            winner or probability of success is inferred. Growth and tax totals
            cover each result&apos;s own horizon; traditional balances still
            carry future taxes. Taxes, RMDs and conversions recalculate under
            each scenario.
          </Notice>
          <DataTable {...model.view.summary} />
          <GoalResults model={model.view.goals} />
          <SelectionControl
            label="Stress chart measure"
            value={model.metric}
            options={model.metricOptions}
            onChange={model.setMetric}
          />
          <ComparisonChart {...model.view.chart} />
          <CheckboxField
            label="Show an original or stressed detailed report"
            checked={model.showDetails}
            onChange={model.setShowDetails}
          />
          {model.showDetails && (
            <SelectionControl
              label="Detailed stress result"
              value={model.detailId}
              options={model.detailOptions}
              onChange={model.setDetail}
            />
          )}
          {model.report && (
            <Stack>
              <Text emphasis>{model.detailLabel}</Text>
              <PlanReport model={model.report} />
            </Stack>
          )}
        </Stack>
      )}
    </Stack>
  )
}
