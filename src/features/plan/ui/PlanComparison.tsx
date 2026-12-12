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
import type { PlanComparisonModel } from '../model/usePlanComparison'
import { Fields } from './Fields'
import { WithdrawalOrder } from './WithdrawalOrder'
import { PlanReport } from './PlanReport'
import { GoalResults } from './GoalResults'

export function PlanComparison({ model }: { model: PlanComparisonModel }) {
  return (
    <Stack>
      <Heading level={2}>Compare strategies</Heading>
      <Notice>
        All strategies use this active plan&apos;s accounts, returns, income,
        spending, phases, RMD assumptions and tax rules. Only automatic
        withdrawal orders, tax-payment orders and Roth conversions differ.
        Editing shared assumptions updates every strategy; calculate again to
        see fresh results. Use Save active plan to keep strategies and their
        copies. Unsaved edits are lost on reload.
      </Notice>
      <Text>
        Start with a copy of the base strategy, then change one instruction at a
        time. Custom initial orders replace shared phase orders unless
        overridden below. Excluding an account affects automatic funding only,
        not its scheduled withdrawals, required minimum distributions or
        transfers. Tax-payment orders fall back to the spending order when
        necessary.
      </Text>
      {!model.taxesEnabled && (
        <Notice>
          Tax modeling is off. Comparisons will not estimate tax savings until
          you enable Tax assumptions.
        </Notice>
      )}
      {model.strategies.map((strategy) => (
        <Panel key={strategy.id} title={strategy.label} icon="calculator">
          <Fields fields={strategy.fields} />
          <CheckboxField
            label="Customize automatic spending withdrawal order"
            checked={strategy.customWithdrawal}
            onChange={strategy.toggleWithdrawal}
          />
          {strategy.customWithdrawal && (
            <WithdrawalOrder model={strategy.withdrawal} />
          )}
          <Fields fields={strategy.taxFields} />
          {strategy.customTax && <WithdrawalOrder model={strategy.taxOrder} />}
          <Heading level={3}>Phase-specific order overrides</Heading>
          <Text muted>
            Unchecked phases keep the shared phase order when using the shared
            strategy, or carry forward the custom strategy order. Check an
            override to control account access during that phase.
          </Text>
          {strategy.phases.map((phase) => (
            <Stack key={phase.id}>
              <Text emphasis>{phase.label}</Text>
              <CheckboxField
                label={`Override spending order in ${phase.label}`}
                checked={phase.withdrawalEnabled}
                onChange={phase.toggleWithdrawal}
              />
              {phase.withdrawalEnabled && (
                <WithdrawalOrder model={phase.withdrawal} />
              )}
              <CheckboxField
                label={`Override tax-payment order in ${phase.label}`}
                checked={phase.taxEnabled}
                onChange={phase.toggleTax}
              />
              {phase.taxEnabled && <WithdrawalOrder model={phase.taxOrder} />}
            </Stack>
          ))}
          <Heading level={3}>Roth conversions</Heading>
          <Fields fields={strategy.conversionFields} />
          {strategy.automatic && (
            <Notice>
              Automatic conversions run only in December, after that
              month&apos;s RMDs, spending and existing taxes. They include taxes
              on tax-funding withdrawals and use the remaining source balance.
              An unfunded spending month earlier in the same year, current
              unpaid taxes, or insufficient bracket room can prevent conversion.
              Ending years without December are skipped; enter any missing
              pre-start income in the shared tax rules. This is a one-year
              bracket-fill policy, not a lifetime tax optimizer or an
              eligibility check. If the Roth account funds taxes, gross
              conversions will exceed the amount retained there.
            </Notice>
          )}
          <Row>
            <Button onClick={strategy.duplicate}>
              Duplicate {strategy.label}
            </Button>
            <Button onClick={strategy.remove}>Remove {strategy.label}</Button>
          </Row>
        </Panel>
      ))}
      <Row>
        <Button onClick={model.add}>Add strategy</Button>
        <Button
          appearance="primary"
          onClick={model.calculate}
          disabled={model.strategies.length === 0}
        >
          Calculate comparison
        </Button>
      </Row>
      {model.stale && (
        <Notice>
          Plan or strategy inputs changed. Calculate comparison again; old
          results are hidden.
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
            No automatic winner is selected. Compare unmet spending and unpaid
            taxes alongside assets. Traditional balances still carry future
            withdrawal taxes; Roth balances are not tax-equivalent. Differences
            are strategy minus base. Tax estimates are not filing calculations.
          </Notice>
          <DataTable {...model.view.summary} />
          <GoalResults model={model.view.goals} />
          <SelectionControl
            label="Comparison chart measure"
            value={model.metric}
            options={model.metricOptions}
            onChange={model.setMetric}
          />
          <ComparisonChart {...model.view.chart} />
          <DataTable {...model.view.accounts} />
          <Text>
            Calendar-year bands include reserved outside income. Use detailed
            reports for the incremental tax and bracket slices attributable to
            each withdrawal or conversion. Calendar years with fewer than 12
            months are partial projections.
          </Text>
          <DataTable {...model.view.calendar} />
          {model.view.conversions.rows.length > 0 && (
            <DataTable {...model.view.conversions} />
          )}
          <CheckboxField
            label="Show a strategy's detailed projection and tax report"
            checked={model.showDetails}
            onChange={model.setShowDetails}
          />
          {model.showDetails && (
            <SelectionControl
              label="Detailed strategy report"
              value={model.detailId}
              options={model.detailOptions}
              onChange={model.setDetail}
            />
          )}
          {model.report && <PlanReport model={model.report} />}
        </Stack>
      )}
    </Stack>
  )
}
