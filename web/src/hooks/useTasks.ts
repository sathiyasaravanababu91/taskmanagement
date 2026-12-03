import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { tasksApi, usersApi } from '../api/endpoints'
import type { CreateTaskInput, TaskFilters, TaskStatus, UpdateTaskInput } from '../api/types'

export const taskKeys = {
  all: ['tasks'] as const,
  list: (filters: TaskFilters) => ['tasks', 'list', filters] as const,
  summary: () => ['tasks', 'summary'] as const,
}

export const userKeys = {
  list: () => ['users', 'list'] as const,
}

export function useTasks(filters: TaskFilters) {
  return useQuery({
    queryKey: taskKeys.list(filters),
    queryFn: () => tasksApi.list(filters),
  })
}

export function useTaskSummary() {
  return useQuery({
    queryKey: taskKeys.summary(),
    queryFn: () => tasksApi.summary(),
  })
}

export function useUsers() {
  return useQuery({
    queryKey: userKeys.list(),
    queryFn: () => usersApi.list(),
    staleTime: 5 * 60 * 1000,
  })
}

/** Refetches both the filtered list and the summary counters after any write. */
function useInvalidateTasks() {
  const queryClient = useQueryClient()
  return () => queryClient.invalidateQueries({ queryKey: taskKeys.all })
}

export function useCreateTask() {
  const invalidate = useInvalidateTasks()

  return useMutation({
    mutationFn: (input: CreateTaskInput) => tasksApi.create(input),
    onSuccess: invalidate,
  })
}

export function useUpdateTask() {
  const invalidate = useInvalidateTasks()

  return useMutation({
    mutationFn: ({ id, input }: { id: string; input: UpdateTaskInput }) =>
      tasksApi.update(id, input),
    onSuccess: invalidate,
  })
}

export function useChangeTaskStatus() {
  const invalidate = useInvalidateTasks()

  return useMutation({
    mutationFn: ({ id, status }: { id: string; status: TaskStatus }) =>
      tasksApi.changeStatus(id, status),
    onSuccess: invalidate,
  })
}

export function useDeleteTask() {
  const invalidate = useInvalidateTasks()

  return useMutation({
    mutationFn: (id: string) => tasksApi.remove(id),
    onSuccess: invalidate,
  })
}
