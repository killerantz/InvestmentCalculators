import { planContainsId, type PlanDraft } from './draft'
import { editorField, type EditorField } from './editorFields'
import {
  commonReminders,
  goalKinds,
  newGoal,
  reminderDateError,
  reminderStatus,
  type GoalDraft,
  type ReminderDraft,
} from './goalDraft'

export function goalEditor(
  plan: PlanDraft,
  update: (edit: (draft: PlanDraft) => void) => void,
) {
  let sequence = 0
  function id(prefix: string): string {
    let value: string
    do {
      value = `${prefix}-${++sequence}`
    } while (planContainsId(plan, value))
    return value
  }
  const now = new Date()
  const today = `${String(now.getFullYear()).padStart(4, '0')}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`
  function editGoal(key: string, change: (goal: GoalDraft) => void) {
    update((draft) => {
      const goal = draft.goals?.find((item) => item.id === key)
      if (!goal) throw new Error('Select an existing goal.')
      change(goal)
    })
  }
  function editReminder(
    key: string,
    change: (reminder: ReminderDraft) => void,
  ) {
    update((draft) => {
      const reminder = draft.reminders?.find((item) => item.id === key)
      if (!reminder) throw new Error('Select an existing reminder.')
      change(reminder)
    })
  }
  const missingReminders = commonReminders.filter(
    (template) =>
      !plan.reminders?.some((item) => item.label === template.label),
  )
  return {
    today,
    addButtons: goalKinds.map((kind) => ({
      ...kind,
      add: () => {
        const key = id('goal')
        update((draft) => {
          draft.goals ??= []
          draft.goals.push(newGoal(draft, key, kind.value))
        })
      },
    })),
    goals: (plan.goals ?? []).map((goal) => {
      const missing = goal.accountIds.filter(
        (key) => !plan.accounts.some((account) => account.id === key),
      )
      const fields: EditorField[] = [
        editorField(
          `${goal.id}-label`,
          'Goal name',
          goal.label,
          (value) =>
            editGoal(goal.id, (item) => {
              item.label = value
            }),
          undefined,
          false,
        ),
        editorField(
          `${goal.id}-amount`,
          'Target amount (nominal $)',
          goal.amount,
          (value) =>
            editGoal(goal.id, (item) => {
              item.amount = value
            }),
          undefined,
          true,
          'Future dollars, not inflation-adjusted purchasing power. A fixed reserve floor keeps the same dollar amount throughout the plan. No default amount is recommended.',
        ),
        ...(goal.kind === 'balance'
          ? [
              editorField(
                `${goal.id}-month`,
                'Target month (YYYY-MM)',
                goal.targetMonth,
                (value) =>
                  editGoal(goal.id, (item) => {
                    item.targetMonth = value
                  }),
                undefined,
                false,
                'Checked at this month-end, after modeled growth, contributions, spending and tax payments. Must fall within the result being assessed.',
              ),
            ]
          : []),
      ]
      return {
        id: goal.id,
        label: goal.label || 'Unnamed goal',
        kind: goal.kind,
        fields,
        enabled: goal.enabled,
        toggle: (enabled: boolean) =>
          editGoal(goal.id, (item) => {
            item.enabled = enabled
          }),
        accounts: plan.accounts.map((account) => ({
          id: account.id,
          label: account.label,
          checked: goal.accountIds.includes(account.id),
          toggle: (checked: boolean) =>
            editGoal(goal.id, (item) => {
              item.accountIds = checked
                ? [...new Set([...item.accountIds, account.id])]
                : item.accountIds.filter((key) => key !== account.id)
            }),
        })),
        hasMissingAccounts: missing.length > 0,
        clearMissing: () =>
          editGoal(goal.id, (item) => {
            item.accountIds = item.accountIds.filter((key) =>
              plan.accounts.some((account) => account.id === key),
            )
          }),
        remove: () =>
          update((draft) => {
            if (!draft.goals) throw new Error('Select an existing goal.')
            draft.goals = draft.goals.filter((item) => item.id !== goal.id)
          }),
      }
    }),
    reminders: (plan.reminders ?? []).map((reminder) => {
      const dateError = reminderDateError(reminder.reviewDate)
      return {
        id: reminder.id,
        label: reminder.label || 'Unnamed reminder',
        notes: reminder.notes,
        completed: reminder.completed,
        status: reminderStatus(reminder, today),
        toggle: (completed: boolean) =>
          editReminder(reminder.id, (item) => {
            item.completed = completed
          }),
        fields: [
          editorField(
            `${reminder.id}-label`,
            'Reminder name',
            reminder.label,
            (value) =>
              editReminder(reminder.id, (item) => {
                item.label = value
              }),
            undefined,
            false,
          ),
          editorField(
            `${reminder.id}-notes`,
            'Things to remember',
            reminder.notes,
            (value) =>
              editReminder(reminder.id, (item) => {
                item.notes = value
              }),
            undefined,
            false,
          ),
          {
            ...editorField(
              `${reminder.id}-date`,
              'Optional review date (YYYY-MM-DD)',
              reminder.reviewDate,
              (value) =>
                editReminder(reminder.id, (item) => {
                  item.reviewDate = value
                }),
              undefined,
              false,
              'An in-app prompt only, not a legal deadline or an external notification. To revisit a reviewed item, uncheck it and change its date.',
            ),
            ...(dateError ? { error: dateError } : {}),
          },
        ],
        remove: () =>
          update((draft) => {
            if (!draft.reminders)
              throw new Error('Select an existing reminder.')
            draft.reminders = draft.reminders.filter(
              (item) => item.id !== reminder.id,
            )
          }),
      }
    }),
    canAddCommonReminders: missingReminders.length > 0,
    addCommonReminders: () => {
      const entries = missingReminders.map((item) => ({
        ...item,
        id: id('reminder'),
        reviewDate: '',
        completed: false,
      }))
      update((draft) => {
        draft.reminders ??= []
        draft.reminders.push(...entries)
      })
    },
    addReminder: () => {
      const key = id('reminder')
      update((draft) => {
        draft.reminders ??= []
        draft.reminders.push({
          id: key,
          label: 'New reminder',
          notes: '',
          reviewDate: '',
          completed: false,
        })
      })
    },
  }
}

export type GoalEditorModel = ReturnType<typeof goalEditor>
