import {
  STATUS_LABELS,
  TASK_PRIORITIES,
  TASK_STATUSES,
  type TaskFilters as Filters,
  type TaskPriority,
  type TaskStatus,
} from '../api/types'
import { Label, Select, TextInput } from './ui'

interface TaskFiltersProps {
  filters: Filters
  onChange: (filters: Filters) => void
}

export function TaskFilters({ filters, onChange }: TaskFiltersProps) {
  return (
    <div data-testid="task-filters" className="grid gap-4 sm:grid-cols-3">
      <div className="sm:col-span-1">
        <Label htmlFor="filter-search">Search</Label>
        <TextInput
          id="filter-search"
          type="search"
          value={filters.search ?? ''}
          placeholder="Title or description"
          onChange={(event) => onChange({ ...filters, search: event.target.value })}
        />
      </div>

      <div>
        <Label htmlFor="filter-status">Status</Label>
        <Select
          id="filter-status"
          value={filters.status ?? ''}
          onChange={(event) =>
            onChange({ ...filters, status: event.target.value as TaskStatus | '' })
          }
        >
          <option value="">All statuses</option>
          {TASK_STATUSES.map((status) => (
            <option key={status} value={status}>
              {STATUS_LABELS[status]}
            </option>
          ))}
        </Select>
      </div>

      <div>
        <Label htmlFor="filter-priority">Priority</Label>
        <Select
          id="filter-priority"
          value={filters.priority ?? ''}
          onChange={(event) =>
            onChange({ ...filters, priority: event.target.value as TaskPriority | '' })
          }
        >
          <option value="">All priorities</option>
          {TASK_PRIORITIES.map((priority) => (
            <option key={priority} value={priority}>
              {priority}
            </option>
          ))}
        </Select>
      </div>
    </div>
  )
}
