/**
 * 领域类型：与后端 com.visionqc.backend 下的 record 一一对应。
 * 后端未把 Long 序列化成字符串，id 一律是 number；时间为 ISO 字符串（LocalDateTime）。
 * 新增/修改接口时先改这里，再改 api/*.ts，让类型错误在编译期暴露。
 */

export type Role = 'ADMIN' | 'INSPECTOR' | 'REVIEWER'

/** 分页查询；page 从 0 开始（与 Spring Pageable 一致） */
export interface PageQuery {
  page?: number
  size?: number
}

export interface PageResult<T> {
  content: T[]
  totalElements: number
  page: number
  size: number
}

// ---- auth -----------------------------------------------------------------
export interface LoginRequest {
  username: string
  password: string
}

export interface CurrentUser {
  id: number
  username: string
  displayName: string
  roles: Role[]
}

// ---- device ---------------------------------------------------------------
export interface Device {
  id: number
  deviceName: string
  deviceCode: string
  deviceStatus: string
  description: string | null
  createdAt: string
  updatedAt: string | null
}

export interface DeviceRequest {
  deviceName: string
  deviceCode: string
  description?: string | null
}

export interface DeviceQuery extends PageQuery {
  keyword?: string
}

// ---- batch ----------------------------------------------------------------
export interface Batch {
  id: number
  batchCode: string
  deviceId: number
  deviceName: string
  productType: string
  captureDate: string
  status: string
  createdAt: string
}

export interface BatchRequest {
  batchCode: string
  deviceId: number
  productType: string
  captureDate: string
}

export interface BatchQuery extends PageQuery {
  deviceId?: number
}

// ---- image ----------------------------------------------------------------
export interface ImageItem {
  id: number
  batchId: number
  taskId: number | null
  originalName: string
  contentType: string
  width: number
  height: number
  sizeBytes: number
  status: string
  createdAt: string
}

export interface ImageQuery extends PageQuery {
  batchId?: number
}

export interface UploadResult {
  imageId: number | null
  taskId: number | null
  originalName: string | null
  duplicate: boolean
  success: boolean
  message: string | null
}

// ---- task / annotation / review --------------------------------------------
export type TaskStatus = 'NEW' | 'ASSIGNED' | 'IN_PROGRESS' | 'SUBMITTED' | 'REJECTED' | 'APPROVED'

export interface Task {
  id: number
  imageId: number
  inspectorId: number | null
  reviewerId: number | null
  status: TaskStatus
  version: number
  remark: string | null
  createdAt: string | null
  updatedAt: string | null
}

export interface TaskQuery extends PageQuery {
  status?: TaskStatus
  batchId?: number
}

export interface Annotation {
  id: number
  taskId: number
  categoryId: number
  xNorm: number
  yNorm: number
  wNorm: number
  hNorm: number
  imgWidth: number
  imgHeight: number
  note: string | null
  updatedAt: string | null
}

/** 保存标注时的单条输入：归一化坐标 0~1，imgWidth/imgHeight 后端必填 */
export interface AnnotationInput {
  categoryId: number
  x: number
  y: number
  w: number
  h: number
  imgWidth: number
  imgHeight: number
  note?: string | null
}

export interface ReviewRecord {
  id: number
  taskId: number
  operatorId: number
  operatorName: string
  action: string
  fromStatus: string | null
  toStatus: string | null
  comment: string | null
  version: number
  createdAt: string
}

export interface DefectCategory {
  id: number
  code: string
  name: string
  description: string | null
}

/** 写操作携带 version，后端用它做乐观锁 */
export interface AssignRequest {
  inspectorId: number
  version: number
  comment?: string | null
}

export interface TaskActionRequest {
  version: number
  comment?: string | null
}

export interface UserSummary {
  id: number
  username: string
  displayName: string
  enabled: boolean
  roles: Role[]
}

export interface UserQuery extends PageQuery {
  role?: Role
}

// ---- statistics -----------------------------------------------------------
export interface StatsOverview {
  totalImages: number
  approved: number
  pendingReview: number
  defectImages: number
}

export interface CategoryCount {
  category: string
  count: number
}

export interface DailyCount {
  date: string
  count: number
}
