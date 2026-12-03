import type { TaskSummary } from '../api/types'

const tiles = [
  { key: 'total', label: 'Total' },
  { key: 'todo', label: 'To do' },
  { key: 'inProgress', label: 'In progress' },
  { key: 'done', label: 'Done' },
  { key: 'overdue', label: 'Overdue' },
] as const

export function SummaryBar({ summary }: { summary: TaskSummary }) {
  return (
    <dl data-testid="summary-bar" className="grid grid-cols-2 gap-3 sm:grid-cols-5">
      {tiles.map(({ key, label }) => (
        <div
          key={key}
          className="rounded-xl border border-slate-200 bg-white px-4 py-3 dark:border-slate-800 dark:bg-slate-900"
        >
          <dt className="text-xs font-medium tracking-wide text-slate-500 uppercase dark:text-slate-400">
            {label}
          </dt>
          <dd
            data-testid={`summary-${key}`}
            className={`mt-1 text-2xl font-semibold tabular-nums ${
              key === 'overdue' && summary.overdue > 0 ? 'text-rose-600 dark:text-rose-400' : ''
            }`}
          >
            {summary[key]}
          </dd>
        </div>
      ))}
    </dl>
  )
}
