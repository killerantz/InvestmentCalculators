import {
  filingStatuses,
  type BracketTaxProjection,
  type BracketSlice,
} from '../../../domain/plan'
import type { DataTableProps } from '@ui'
import { formatMoney } from '../../../shared/numbers'
import type { PlanDraft } from './draft'

const percentage = (rate: number) => `${Number((rate * 100).toFixed(2))}%`

export function bracketReportView(
  projection: BracketTaxProjection,
  draft: PlanDraft,
  selectedYear?: number,
) {
  const selected =
    projection.calendarYears.find((row) => row.calendarYear === selectedYear) ??
    projection.calendarYears[0]
  if (!selected)
    throw new Error('Bracket projections must include a calendar-year result.')
  const snapshot = selected.snapshot
  const years: DataTableProps = {
    caption: 'Federal bracket estimates by calendar year (nominal dollars)',
    columns: [
      'Tax year',
      'Rule version',
      'Reference year',
      'Filing status',
      'Months modeled',
      'Total estimated tax including outside income ($)',
      'Outside-income baseline tax, not charged ($)',
      'Additional tax charged by plan ($)',
    ],
    rows: projection.calendarYears.map((row) => ({
      id: String(row.calendarYear),
      cells: [
        String(row.calendarYear),
        row.ruleLabel,
        `${row.referenceYear}${row.referenceYear !== row.calendarYear ? ' (fixed-dollar assumption)' : ' (editable)'}`,
        filingStatuses.find((status) => status.value === row.filingStatus)
          ?.label ?? row.filingStatus,
        String(row.monthsModeled),
        formatMoney(row.snapshot.totalTaxCents),
        formatMoney(row.baselineTaxCents),
        formatMoney(row.incrementalTaxCents),
      ],
    })),
  }
  const amounts = [
    ['ordinaryIncomeCents', 'Ordinary income, including outside income'],
    [
      'preferentialIncomeCents',
      'Long-term gains / qualified dividends, including outside income',
    ],
    ['magiCents', 'Modeled MAGI for senior phaseout'],
    ['standardDeductionCents', 'Base deduction assumption'],
    ['age65DeductionCents', 'Age-65 additional standard deduction'],
    ['seniorDeductionCents', 'Enhanced senior deduction after phaseout'],
    ['manualDeductionCents', 'Additional dated deductions'],
    ['ordinaryTaxableCents', 'Ordinary income after deductions'],
    [
      'preferentialTaxableCents',
      'Preferential income after remaining deductions',
    ],
    [
      'ordinaryTaxCents',
      'Total ordinary bracket tax, including outside income',
    ],
    [
      'preferentialTaxCents',
      'Total preferential tax, including outside income',
    ],
  ] as const
  const detail: DataTableProps = {
    caption: `${selected.calendarYear}: income and deductions (calendar-year snapshot)`,
    columns: ['Measure', 'Amount'],
    rows: [
      ...amounts.map(([key, label]) => ({
        id: key,
        cells: [label, formatMoney(snapshot[key])],
      })),
      {
        id: 'next-rate',
        cells: [
          'Rate on next taxable ordinary-income dollar',
          percentage(snapshot.nextOrdinaryRate),
        ],
        help: 'This statutory bracket rate is not the effective tax rate of a withdrawal. Deduction phaseouts and moving earlier gains into higher bands can add tax.',
      },
      {
        id: 'room',
        cells: [
          'Taxable ordinary-income room in that band',
          snapshot.ordinaryRoomCents === null
            ? 'No upper limit'
            : formatMoney(snapshot.ordinaryRoomCents),
        ],
        help: 'Space measured in taxable income, not gross withdrawals or Roth conversions. Phaseouts can consume this space faster. Unused deductions can shelter income before it fills a band. Partial-year figures omit activity not entered in the plan.',
      },
    ],
  }
  const bands: DataTableProps = {
    caption: `${selected.calendarYear}: occupied taxable-income bands, including outside income`,
    columns: ['Income type', 'Band', 'Rate', 'Income in band ($)'],
    rows: [
      ['Ordinary', snapshot.ordinarySlices] as const,
      [
        'Long-term gains / qualified dividends',
        snapshot.preferentialSlices,
      ] as const,
    ].flatMap(([kind, slices]) =>
      slices.map((slice, index) => ({
        id: `${kind}-${index}`,
        cells: [
          kind,
          `${index === 0 ? '$0.00' : formatMoney(slices[index - 1]!.upToCents!)} to ${slice.upToCents === null ? 'no upper limit' : formatMoney(slice.upToCents)}`,
          percentage(slice.rate),
          formatMoney(slice.amountCents),
        ],
      })),
    ),
  }
  const changes = (slices: readonly BracketSlice[]) =>
    slices
      .filter((slice) => slice.amountCents !== 0)
      .map(
        (slice) =>
          `${percentage(slice.rate)}: ${slice.amountCents > 0 ? '+' : ''}${formatMoney(slice.amountCents)}`,
      )
      .join('; ') || 'No change'
  const events: DataTableProps = {
    caption: `${selected.calendarYear}: incremental tax by event (in calculation order)`,
    columns: [
      'Month',
      'Event',
      'Added ordinary income ($)',
      'Added gains / qualified dividends ($)',
      'Senior deduction lost ($)',
      'Ordinary band changes',
      'Preferential band changes',
      'Additional tax ($)',
    ],
    rows: projection.events
      .filter(
        (event) =>
          Number(event.calendarMonth.slice(0, 4)) === selected.calendarYear,
      )
      .map((event, index) => {
        const incomeId = event.description.startsWith('Income stream: ')
          ? event.description.slice('Income stream: '.length)
          : undefined
        const description = incomeId
          ? `Income: ${draft.finance?.incomes.find((income) => income.id === incomeId)?.label ?? incomeId}`
          : event.description
        return {
          id: String(index),
          cells: [
            event.calendarMonth,
            description,
            formatMoney(event.ordinaryIncomeCents),
            formatMoney(event.preferentialIncomeCents),
            formatMoney(event.deductionLostCents),
            changes(event.ordinarySlices),
            changes(event.preferentialSlices),
            formatMoney(event.incrementalTaxCents),
          ],
        }
      }),
  }
  return {
    years,
    detail,
    bands,
    events,
    year: String(selected.calendarYear),
    yearOptions: projection.calendarYears.map((row) => ({
      value: String(row.calendarYear),
      label: String(row.calendarYear),
    })),
  }
}
