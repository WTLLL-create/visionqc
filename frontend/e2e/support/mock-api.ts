import type { Page } from '@playwright/test'
import { testImage } from './png'

/**
 * 前端 E2E 的 API 夹具。
 *
 * 真实浏览器 + 真实 Fabric 画布 + 真实鼠标事件，后端用固定返回替换。
 * 这样验证的是前端的交互与坐标换算；后端的落库/权限由后端集成测试覆盖，两者在报告里分开说明。
 * 所有写请求都会被记录（savedPayloads），用于断言"发出去的坐标"是否符合预期。
 */

export interface MockTask {
  id: number
  imageId: number
  inspectorId: number | null
  reviewerId: number | null
  status: string
  version: number
  remark: string | null
  createdAt: string
  updatedAt: string
}

export interface MockImage {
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

export interface MockAnnotation {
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

export interface SavedPayloadItem {
  categoryId: number
  x: number
  y: number
  w: number
  h: number
  imgWidth: number
  imgHeight: number
  note: string
}

export interface MockState {
  task: MockTask
  image: MockImage
  annotations: MockAnnotation[]
  categories: { id: number; name: string }[]
  savedPayloads: SavedPayloadItem[][]
  annotationRequests: number
  /** 置 true 时下一次保存返回 500，用于验证失败提示与重试 */
  failNextSave?: boolean
}

let seq = 1000

export function createState(overrides: Partial<MockState> = {}): MockState {
  const task: MockTask = {
    id: 1,
    imageId: 500,
    inspectorId: 2,
    reviewerId: 3,
    status: 'IN_PROGRESS',
    version: 1,
    remark: null,
    createdAt: '2026-11-01T09:00:00',
    updatedAt: '2026-11-01T09:00:00'
  }
  const image: MockImage = {
    id: 500,
    batchId: 20,
    taskId: 1,
    originalName: 'fixture-800x600.png',
    contentType: 'image/png',
    width: 800,
    height: 600,
    sizeBytes: 12345,
    status: 'ACTIVE',
    createdAt: '2026-11-01T09:00:00'
  }
  return {
    task,
    image,
    annotations: [],
    categories: [
      { id: 1, name: '划痕' },
      { id: 2, name: '凹坑' },
      { id: 3, name: '污渍' }
    ],
    savedPayloads: [],
    annotationRequests: 0,
    ...overrides
  }
}

const json = (body: unknown, status = 200) => ({
  status,
  contentType: 'application/json',
  body: JSON.stringify(body)
})

export async function installMockApi(page: Page, state: MockState): Promise<void> {
  const png = testImage(state.image.width, state.image.height)

  await page.route('**/api/v1/**', async (route) => {
    const req = route.request()
    const url = new URL(req.url())
    const path = url.pathname.replace(/^\/api\/v1/, '')
    const method = req.method()

    // 任务
    if (path === '/tasks' && method === 'GET') {
      return route.fulfill(json({
        content: [state.task],
        totalElements: 1,
        page: 0,
        size: 20
      }))
    }
    if (path === `/tasks/${state.task.id}` && method === 'GET') {
      return route.fulfill(json(state.task))
    }
    if (path === `/tasks/${state.task.id}/annotations` && method === 'GET') {
      state.annotationRequests += 1
      return route.fulfill(json(state.annotations))
    }
    if (path === `/tasks/${state.task.id}/annotations` && method === 'PUT') {
      if (state.failNextSave) {
        state.failNextSave = false
        return route.fulfill(json({ message: '数据库连接中断，请重试' }, 500))
      }
      const body = req.postDataJSON() as { annotations: SavedPayloadItem[] }
      state.savedPayloads.push(body.annotations)
      state.annotations = body.annotations.map((item) => ({
        id: ++seq,
        taskId: state.task.id,
        categoryId: item.categoryId,
        xNorm: item.x,
        yNorm: item.y,
        wNorm: item.w,
        hNorm: item.h,
        imgWidth: item.imgWidth,
        imgHeight: item.imgHeight,
        note: item.note || null,
        updatedAt: '2026-11-01T10:00:00'
      }))
      return route.fulfill(json(state.annotations))
    }
    if (path === `/tasks/${state.task.id}/history` && method === 'GET') {
      return route.fulfill(json([]))
    }
    if (method === 'POST' && path.startsWith(`/tasks/${state.task.id}/`)) {
      const action = path.split('/').pop()
      const next: Record<string, string> = {
        start: 'IN_PROGRESS',
        submit: 'SUBMITTED',
        approve: 'APPROVED',
        reject: 'REJECTED'
      }
      if (action && next[action]) {
        state.task = { ...state.task, status: next[action], version: state.task.version + 1 }
      }
      return route.fulfill(json(state.task))
    }

    // 图片
    if (path === `/images/${state.image.id}` && method === 'GET') {
      return route.fulfill(json(state.image))
    }
    if (path === `/images/${state.image.id}/file` && method === 'GET') {
      return route.fulfill({ status: 200, contentType: 'image/png', body: png })
    }

    // 基础数据
    if (path === '/defect-categories' && method === 'GET') {
      return route.fulfill(json(state.categories))
    }
    if (path === '/batches' && method === 'GET') {
      return route.fulfill(json({
        content: [{
          id: 20, batchCode: 'B-2026-001', productType: '金属件',
          status: 'OPEN', imageCount: 1, createdAt: '2026-11-01T09:00:00'
        }],
        totalElements: 1,
        page: 0,
        size: 100
      }))
    }
    if (path === '/auth/me' && method === 'GET') {
      return route.fulfill(json({
        id: 2, username: 'inspector', displayName: '质检员',
        roles: ['INSPECTOR', 'REVIEWER']
      }))
    }

    // 其余接口给空成功响应，避免页面初始化时的无关请求打断用例
    return route.fulfill(json({}))
  })
}

/** 预置一条标注（归一化坐标），用于拖动/缩放/回读用例 */
export function annotationAt(
  x: number, y: number, w: number, h: number,
  categoryId = 1, note = '预置框'
): MockAnnotation {
  return {
    id: ++seq,
    taskId: 1,
    categoryId,
    xNorm: x,
    yNorm: y,
    wNorm: w,
    hNorm: h,
    imgWidth: 800,
    imgHeight: 600,
    note,
    updatedAt: '2026-11-01T09:30:00'
  }
}
