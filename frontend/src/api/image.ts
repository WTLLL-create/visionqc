import request from './request'
import type { ImageItem, ImageQuery, PageResult, UploadResult } from './types'

// 图片：上传(ADMIN)/列表/详情/二进制/删除
export const uploadImages = (batchId: number, formData: FormData): Promise<UploadResult[]> =>
  request.post(`/images/upload/${batchId}`, formData, {
    headers: { 'Content-Type': 'multipart/form-data' }
  })

export const listImages = (params: ImageQuery): Promise<PageResult<ImageItem>> =>
  request.get('/images', { params })
export const getImage = (id: number): Promise<ImageItem> => request.get(`/images/${id}`)
export const deleteImage = (id: number): Promise<void> => request.delete(`/images/${id}`)
// 图片二进制地址（浏览器直接访问，同源自动带 Cookie）
export const imageFileUrl = (id: number): string => `/api/v1/images/${id}/file`
