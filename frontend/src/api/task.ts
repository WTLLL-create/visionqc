import request from './request'
import type {
  Annotation,
  AnnotationInput,
  AssignRequest,
  DefectCategory,
  PageResult,
  ReviewRecord,
  Task,
  TaskActionRequest,
  TaskQuery,
  UserQuery,
  UserSummary
} from './types'

export const listTasks = (params: TaskQuery): Promise<PageResult<Task>> => request.get('/tasks', { params })
export const getTask = (id: number): Promise<Task> => request.get(`/tasks/${id}`)
export const listTaskAnnotations = (taskId: number): Promise<Annotation[]> =>
  request.get(`/tasks/${taskId}/annotations`)
export const saveTaskAnnotations = (taskId: number, annotations: AnnotationInput[]): Promise<Annotation[]> =>
  request.put(`/tasks/${taskId}/annotations`, { annotations })
export const listTaskHistory = (taskId: number): Promise<ReviewRecord[]> =>
  request.get(`/tasks/${taskId}/history`)
export const listDefectCategories = (): Promise<DefectCategory[]> => request.get('/defect-categories')

export const assignTask = (taskId: number, data: AssignRequest): Promise<Task> =>
  request.post(`/tasks/${taskId}/assign`, data)
export const startTask = (taskId: number, data: TaskActionRequest): Promise<Task> =>
  request.post(`/tasks/${taskId}/start`, data)
export const submitTask = (taskId: number, data: TaskActionRequest): Promise<Task> =>
  request.post(`/tasks/${taskId}/submit`, data)
export const approveTask = (taskId: number, data: TaskActionRequest): Promise<Task> =>
  request.post(`/tasks/${taskId}/approve`, data)
export const rejectTask = (taskId: number, data: TaskActionRequest): Promise<Task> =>
  request.post(`/tasks/${taskId}/reject`, data)

export const listUsers = (params: UserQuery): Promise<PageResult<UserSummary>> => request.get('/users', { params })
