import {
  Button,
  CheckboxField,
  Heading,
  Notice,
  Panel,
  Row,
  Stack,
  Text,
} from '@ui'
import type { GoalEditorModel } from '../model/goalEditor'
import type { GoalExperimentsModel } from '../model/useGoalExperiments'
import { Fields } from './Fields'
import { GoalExperiments } from './GoalExperiments'

export function GoalsEditor({
  model,
  calculate,
  experiments,
}: {
  model: GoalEditorModel
  calculate: () => void
  experiments: GoalExperimentsModel | null
}) {
  return (
    <Stack>
      <Heading level={2}>Goals &amp; reminders</Heading>
      <Notice>
        Optional planning targets and things to remember, not personalized
        advice. Goals measure existing projections. They do not add expenses,
        increase savings, reserve money or change withdrawals. Save active plan
        to retain goals, unfinished entries and your checklist.
      </Notice>
      <Text>
        Select the accounts to measure for each goal. New reserve goals
        initially select savings/cash only; other goals initially select all
        current accounts. Later-added accounts are not automatically included.
        Overlapping goals may count the same funds; they are not separately
        funded promises.
      </Text>
      <Row>
        {model.addButtons.map((item) => (
          <Button key={item.value} onClick={item.add}>
            Add {item.label.toLowerCase()}
          </Button>
        ))}
      </Row>
      {model.goals.map((goal) => (
        <Panel key={goal.id} title={goal.label} icon="calculator">
          <CheckboxField
            label={`Assess ${goal.label}`}
            checked={goal.enabled}
            onChange={goal.toggle}
          />
          <Fields fields={goal.fields} />
          {goal.kind === 'reserve' && (
            <Text>
              Checks the opening balance and every month-end across the entire
              result. Reports the lowest balance and first breach, even if the
              reserve later recovers. It does not check intramonth liquidity.
            </Text>
          )}
          {goal.kind === 'legacy' && (
            <Text>
              Checks each result&apos;s final month. A longer-retirement stress
              uses its extended end date. This is a balance cushion, not an
              after-tax inheritance estimate.
            </Text>
          )}
          <Heading level={3}>Accounts measured for this goal</Heading>
          {goal.accounts.map((account) => (
            <CheckboxField
              key={account.id}
              label={account.label}
              checked={account.checked}
              onChange={account.toggle}
            />
          ))}
          {goal.hasMissingAccounts && (
            <Notice tone="error">
              A selected account was removed. This goal cannot be assessed until
              its selection is corrected.
              <Button onClick={goal.clearMissing}>
                Clear removed goal accounts
              </Button>
            </Notice>
          )}
          <Button onClick={goal.remove}>Remove {goal.label}</Button>
        </Panel>
      ))}
      <Button appearance="primary" onClick={calculate}>
        Calculate projection &amp; goals
      </Button>
      <Text muted>
        Opens the projection report. Goal assessments also appear when you
        calculate strategy comparisons and stress tests. Missing or invalid goal
        inputs are reported as Not assessed; they do not prevent cash-flow
        calculations.
      </Text>
      {experiments && <GoalExperiments model={experiments} />}
      <Panel title="Review checklist" icon="components">
        <Text>
          General prompts to help you remember relevant topics, not a complete
          checklist or a determination that an action is needed. Edit or remove
          anything that does not apply. Verify rules and dates with official
          sources or a qualified professional when needed.
        </Text>
        <Text muted>
          Review status as of {model.today} (this device&apos;s local date).
          Dates are shown only inside the app; no emails, notifications,
          automatic recurrence, account actions or tax filings are performed.
        </Text>
        <Row>
          <Button
            onClick={model.addCommonReminders}
            disabled={!model.canAddCommonReminders}
          >
            Add common review reminders
          </Button>
          <Button onClick={model.addReminder}>Add custom reminder</Button>
        </Row>
        {model.reminders.map((reminder) => (
          <Panel key={reminder.id} title={reminder.label} icon="components">
            <Text emphasis>{reminder.status}</Text>
            <Text>{reminder.notes}</Text>
            <CheckboxField
              label={`Reviewed: ${reminder.label}`}
              checked={reminder.completed}
              onChange={reminder.toggle}
            />
            <Fields fields={reminder.fields} />
            <Button onClick={reminder.remove}>Remove {reminder.label}</Button>
          </Panel>
        ))}
      </Panel>
    </Stack>
  )
}
