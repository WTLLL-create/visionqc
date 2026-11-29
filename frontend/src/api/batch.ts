import request from './request'
import type { Batch, BatchQuery, BatchRequest, PageResult } from './types'

export const listBatches = (params: BatchQuery): Promise<PageResult<Batch>> =>
  request.get('/batches', { params })
export const getBatch = (id: number): Promise<Batch> => request.get(`/batches/${id}`)
export const createBatch = (data: BatchRequest): Promise<Batch> => request.post('/batches', data)
export const closeBatch = (id: number): Promise<Batch> => request.post(`/batches/${id}/close`)
