import {
  Button,
  ComparisonChart,
  DataTable,
  Notice,
  Panel,
  Row,
  SelectionControl,
  Stack,
  Text,
} from '@ui'
import type { GoalExperimentsModel } from '../model/useGoalExperiments'
import { Fields } from './Fields'
import { GoalResults } from './GoalResults'

export function GoalExperiments({ model }: { model: GoalExperimentsModel }) {
  return (
    <Panel title="Goal-funding experiments" icon="calculator">
      <Text>
        Explore extra savings in one life phase, lower baseline spending, or a
        different dated goal. Experiments are independent: they compare this
        plan&apos;s base instructions, not its strategy variants or stress
        cases. No investment recommendations, new eligibility rules or
        guarantees.
      </Text>
      <Notice>
        Extra savings are new money already budgeted outside this model. Lower
        spending already keeps more money in the plan: do not count that same
        money again as extra external savings. Goals can share accounts; meeting
        one target does not prove that every goal or spending need is funded.
      </Notice>
      {!model.canAdd && (
        <Text>
          Add and include a dated balance goal to create an experiment.
        </Text>
      )}
      <Button onClick={model.add} disabled={!model.canAdd}>
        Add goal experiment
      </Button>
      {model.options.length > 0 && (
        <Stack>
          <SelectionControl
            label="Active goal experiment"
            value={model.selected}
            options={model.options}
            onChange={model.select}
          />
          <Fields fields={model.fields} />
          <Row>
            <Button appearance="primary" onClick={model.calculate}>
              Calculate goal experiment
            </Button>
            <Button onClick={model.duplicate}>Duplicate goal experiment</Button>
            <Button onClick={model.remove}>Remove goal experiment</Button>
          </Row>
          <Fields fields={model.limitFields} />
          <Button onClick={model.estimate}>
            Estimate extra monthly savings
          </Button>
          <Text muted>
            The estimate tests one account and one phase under the entered
            assumptions. It is not a guaranteed minimum or a lifetime optimizer:
            taxes, transfers and withdrawal policies can affect the relationship
            between extra savings and the selected balance. It does not choose
            spending reductions, target dates or account access for you.
          </Text>
        </Stack>
      )}
      {model.stale && (
        <Notice>
          Inputs or the selected experiment changed. Recalculate; outdated
          comparisons and estimates are hidden.
        </Notice>
      )}
      {model.errors.length > 0 && (
        <Notice tone="error">
          <Stack>
            <Text emphasis>Correct these issues before continuing</Text>
            {model.errors.map((error, index) => (
              <Text key={index}>{error}</Text>
            ))}
          </Stack>
        </Notice>
      )}
      {model.estimateMessage && (
        <Notice>
          <Stack>
            <Text>{model.estimateMessage}</Text>
            {model.estimateFound && (
              <Button onClick={model.useEstimate}>
                Use estimate in experiment
              </Button>
            )}
          </Stack>
        </Notice>
      )}
      {model.view && (
        <Stack>
          <Text>
            The goal table shows the original and experimental target dates. No
            winner is selected. Check taxes, unmet spending, reserves and other
            goals, not only the target you are exploring.
          </Text>
          <GoalResults model={model.view.goals} />
          <DataTable {...model.view.contributions} />
          <DataTable {...model.view.summary} />
          <ComparisonChart {...model.view.chart} />
          <Button onClick={model.keep}>Keep experiment as a new plan</Button>
          <Text muted>
            Creates a separate editable plan with these phase, spending and goal
            changes. The original plan and its saved experiment drafts remain
            unchanged. The new plan keeps other strategies, stress cases and
            reminders, but starts without experiment drafts to avoid applying
            the same changes twice. Save each plan separately; there is no
            autosave. You can run existing strategy comparisons and stress tests
            on the new plan.
          </Text>
        </Stack>
      )}
    </Panel>
  )
}
