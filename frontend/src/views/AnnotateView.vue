<template>
  <el-card class="workbench">
    <template #header>
      <div class="header">
        <el-page-header @back="goBack" :content="`缺陷标注工作台 · 任务 #${taskId}`" />
        <div class="status">
          <el-tag v-if="task" :type="editable ? 'success' : 'warning'">
            {{ task.status }}{{ editable ? '（可编辑）' : '（只读）' }}
          </el-tag>
          <span v-if="image" class="meta">原图 {{ image.width }}×{{ image.height }}</span>
          <span class="meta">标注 {{ rectCount }} 个</span>
        </div>
      </div>
    </template>

    <div class="toolbar">
      <el-button-group>
        <el-button @click="zoomBy(0.2)" title="放大">＋</el-button>
        <el-button @click="zoomBy(-0.2)" title="缩小">－</el-button>
        <el-button @click="fitView">适应窗口</el-button>
        <el-button @click="resetZoom">100%</el-button>
      </el-button-group>
      <span class="zoom">{{ Math.round(zoomPercent) }}%</span>
      <el-button :type="drawMode ? 'danger' : 'primary'" :disabled="!editable" @click="toggleDraw">
        {{ drawMode ? '退出绘制' : '绘制矩形' }}
      </el-button>
      <el-button :type="panMode ? 'warning' : 'default'" @click="panMode = !panMode">
        {{ panMode ? '退出拖动' : '拖动图片' }}
      </el-button>
      <el-button type="danger" plain :disabled="!activeRect" @click="deleteActive">删除选中</el-button>

      <el-select v-model="activeCategoryId" placeholder="缺陷类别" style="width: 150px"
                 :disabled="!activeRect || !editable" @change="applyCategory">
        <el-option v-for="c in categories" :key="c.id" :label="c.name" :value="c.id" />
      </el-select>
      <el-input v-model="activeNote" placeholder="选中标注后填写备注" style="width: 220px"
                :disabled="!activeRect || !editable" @change="applyNote" />

      <el-button type="success" :loading="saving" :disabled="!editable" @click="save">保存标注</el-button>
      <el-button @click="loadAnnotations" :disabled="!editable">重新加载</el-button>

      <el-button v-if="task && ['ASSIGNED','REJECTED'].includes(task.status)" type="warning"
                 :loading="acting" @click="startWork">
        {{ task.status === 'REJECTED' ? '继续修改' : '开始标注' }}
      </el-button>
      <el-button v-if="task && task.status === 'IN_PROGRESS'" type="primary"
                 :loading="acting" @click="submitReview">提交审核</el-button>
      <el-tag v-if="task && task.status === 'SUBMITTED'" type="warning">已提交，等待审核</el-tag>
      <el-tag v-if="task && task.status === 'APPROVED'" type="success">审核已通过</el-tag>
    </div>

    <div class="body">
      <div class="canvas-wrap" ref="wrapEl" v-loading="loading" :data-ready="ready ? 'yes' : 'no'">
        <canvas ref="canvasEl"></canvas>
        <div v-if="!loading && errors" class="error-tip">{{ errors }}</div>
      </div>

      <div class="side">
        <h4>标注列表</h4>
        <el-empty v-if="!rectList.length" description="还没有标注框" :image-size="60" />
        <div v-for="(item, idx) in rectList" :key="item.annoId" class="rect-item"
             :class="{ active: item.annoId === activeRect?.annoId }" @click="selectRect(item)">
          <div class="rect-title">
            <span>#{{ idx + 1 }} {{ categoryName(item.categoryId) }}</span>
            <el-button link type="danger" :disabled="!editable" @click.stop="removeByAnnoId(item.annoId)">删除</el-button>
          </div>
          <div class="rect-sub">
            x={{ item.xNorm.toFixed(3) }}, y={{ item.yNorm.toFixed(3) }},
            w={{ item.wNorm.toFixed(3) }}, h={{ item.hNorm.toFixed(3) }}
          </div>
          <div v-if="item.note" class="rect-note">{{ item.note }}</div>
        </div>

        <el-divider />
        <div class="tips">
          <p>操作说明：</p>
          <p>1. 滚轮缩放，按住 Alt 或开启"拖动图片"平移</p>
          <p>2. 点击"绘制矩形"后在图上拖拽画框</p>
          <p>3. 选中框后可拖动/缩放，Delete 删除</p>
          <p>4. 坐标按原图归一化存库，刷新后精确恢复</p>
        </div>
      </div>
    </div>
  </el-card>
</template>

<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { ElMessage, ElMessageBox } from 'element-plus'
import { Canvas, FabricImage, Point, Rect } from 'fabric'
import type { FabricObject } from 'fabric'
import {
  getTask, listTaskAnnotations, saveTaskAnnotations, listDefectCategories, startTask, submitTask
} from '../api/task'
import { getImage, imageFileUrl } from '../api/image'
import type { Annotation, AnnotationInput, DefectCategory, ImageItem, Task } from '../api/types'
import {
  MAX_ZOOM, MIN_RECT_PX, MIN_ZOOM, clampPixelRect, isValidNormRect, toNormRect, toPixelRect
} from '../types/canvas'

const route = useRoute()
const router = useRouter()
const taskId = Number(route.params.taskId)

const wrapEl = ref<HTMLDivElement | null>(null)
const canvasEl = ref<HTMLCanvasElement | null>(null)
const loading = ref(false)
const saving = ref(false)
const acting = ref(false)
const errors = ref('')
/** 画布初始化 + 底图 + 标注都就绪后才置 true，E2E 用它判断可以开始操作 */
const ready = ref(false)
const task = ref<Task | null>(null)
const image = ref<ImageItem | null>(null)
const categories = ref<DefectCategory[]>([])
const rectList = ref<NormRectItem[]>([])
const rectCount = computed(() => rectList.value.length)
const zoomPercent = ref(100)
const drawMode = ref(false)
const panMode = ref(false)
const activeRect = ref<AnnoRect | null>(null)
const activeCategoryId = ref<number | null>(null)
const activeNote = ref('')
const editable = computed(
  () => !!task.value && (['NEW', 'ASSIGNED', 'IN_PROGRESS', 'REJECTED'] as string[]).includes(task.value.status)
)

/** Fabric 矩形叠加业务字段：categoryId / note 仅前端持有，annoId 只在本次会话内稳定 */
type AnnoRect = Rect & { categoryId: number | null; note: string; annoId: number }
/** 右侧列表项：归一化坐标 + 展示用内容 */
interface NormRectItem {
  annoId: number
  categoryId: number | null
  note: string
  xNorm: number
  yNorm: number
  wNorm: number
  hNorm: number
}

/** 把 Fabric 事件对象收敛成我们真正用到的字段，避免依赖具体泛型 */
interface PointerEventLike {
  e: MouseEvent
  scenePoint?: Point
  target?: FabricObject | null
  selected?: FabricObject[]
}

let canvas: Canvas | null = null
let baseImage: FabricImage | null = null
let drawing = false
let startPoint: Point | null = null
let currentRect: AnnoRect | null = null
let panning = false
let lastPan: { x: number; y: number } | null = null
let suppressNoteSync = false
/** 用户手动缩放/平移过之后，容器尺寸变化不再自动 fit，避免打断当前视图 */
let userAdjustedView = false
let resizeObserver: ResizeObserver | null = null

const categoryMap = computed(() => Object.fromEntries(categories.value.map((c) => [c.id, c.name])) as Record<number, string>)

function categoryName(id: number | null): string {
  if (id == null) return '未分类'
  return categoryMap.value[id] || `类别#${id}`
}

function goBack(): void {
  router.back()
}

function initCanvas(): void {
  if (!canvasEl.value) return
  canvas = new Canvas(canvasEl.value, {
    backgroundColor: '#202225',
    preserveObjectStacking: true,
    selection: true
  })
  resizeCanvas()
  bindEvents()
}

function resizeCanvas(): void {
  if (!canvas || !wrapEl.value) return
  const width = Math.max(wrapEl.value.clientWidth, 1)
  const height = Math.max(wrapEl.value.clientHeight, 1)
  canvas.setDimensions({ width, height })
}

/**
 * 容器尺寸变化时同步画布尺寸；若用户没手动调过视图，顺带重新适应窗口。
 * 首次渲染时卡片布局未稳定，容器会从 0/最小值涨到实际宽度，只 resize 不 fit 会让底图缩在一角。
 */
function onContainerResize(): void {
  if (!canvas) return
  const beforeW = canvas.getWidth()
  const beforeH = canvas.getHeight()
  resizeCanvas()
  if (canvas.getWidth() === beforeW && canvas.getHeight() === beforeH) return
  if (image.value && !userAdjustedView) fitView()
}

function bindEvents(): void {
  if (!canvas) return
  canvas.on('mouse:wheel', (opt) => {
    const e = (opt as unknown as { e: WheelEvent }).e
    e.preventDefault()
    e.stopPropagation()
    const factor = 1 - e.deltaY / 500
    let zoom = canvas!.getZoom() * factor
    zoom = Math.min(Math.max(zoom, MIN_ZOOM), MAX_ZOOM)
    userAdjustedView = true
    canvas!.zoomToPoint(new Point(e.offsetX, e.offsetY), zoom)
    zoomPercent.value = zoom * 100
  })

  canvas.on('mouse:down', (opt) => {
    const { e, target } = opt as unknown as PointerEventLike
    if (panMode.value || e.altKey || e.button === 1) {
      panning = true
      userAdjustedView = true
      lastPan = { x: e.clientX, y: e.clientY }
      canvas!.selection = false
      canvas!.discardActiveObject()
      suppressNoteSync = true
      setActive(null)
      suppressNoteSync = false
      return
    }
    if (drawMode.value && editable.value && !target) {
      startDraw(opt as unknown as PointerEventLike)
    }
  })

  canvas.on('mouse:move', (opt) => {
    const { e } = opt as unknown as PointerEventLike
    if (panning && lastPan) {
      const vpt = canvas!.viewportTransform
      vpt[4] += e.clientX - lastPan.x
      vpt[5] += e.clientY - lastPan.y
      canvas!.setViewportTransform(vpt)
      lastPan = { x: e.clientX, y: e.clientY }
      return
    }
    if (drawing && currentRect && startPoint) {
      const p = clampScenePoint(scenePointFromEvent(opt as unknown as PointerEventLike))
      const left = Math.min(startPoint.x, p.x)
      const top = Math.min(startPoint.y, p.y)
      currentRect.set({
        left,
        top,
        width: Math.abs(p.x - startPoint.x),
        height: Math.abs(p.y - startPoint.y)
      })
      currentRect.setCoords()
      canvas!.requestRenderAll()
    }
  })

  canvas.on('mouse:up', () => {
    if (panning) {
      panning = false
      lastPan = null
      canvas!.selection = true
      return
    }
    if (drawing && currentRect) {
      finishDraw()
    }
  })

  canvas.on('selection:created', (opt) => onSelection((opt as unknown as PointerEventLike).selected?.[0]))
  canvas.on('selection:updated', (opt) => onSelection((opt as unknown as PointerEventLike).selected?.[0]))
  canvas.on('selection:cleared', () => {
    if (!suppressNoteSync) setActive(null)
  })

  canvas.on('object:modified', (opt) => {
    const target = (opt as unknown as PointerEventLike).target
    if (target && target !== baseImage) {
      clampObject(target as AnnoRect)
      syncRectList()
    }
  })

  window.addEventListener('keydown', onKeyDown)
  window.addEventListener('keyup', onKeyUp)
  window.addEventListener('resize', resizeCanvas)
  if (wrapEl.value && typeof ResizeObserver !== 'undefined') {
    resizeObserver = new ResizeObserver(() => onContainerResize())
    resizeObserver.observe(wrapEl.value)
  }
}

function onKeyDown(e: KeyboardEvent): void {
  if ((e.key === 'Delete' || e.key === 'Backspace') && activeRect.value && editable.value) {
    e.preventDefault()
    deleteActive()
  }
}

function onKeyUp(): void {
  if (canvas) canvas.defaultCursor = 'default'
}

/** 屏幕坐标 → 原图像素坐标：优先用 Fabric 的 scenePoint，缺失时按 viewportTransform 反算 */
function scenePointFromEvent(opt: PointerEventLike): Point {
  if (opt.scenePoint) return new Point(opt.scenePoint.x, opt.scenePoint.y)
  if (!canvas) return new Point(0, 0)
  const e = opt.e
  const rect = canvas.upperCanvasEl.getBoundingClientRect()
  const vpt = canvas.viewportTransform
  return new Point(
    (e.clientX - rect.left - vpt[4]) / vpt[0],
    (e.clientY - rect.top - vpt[5]) / vpt[3]
  )
}

function clampScenePoint(p: Point): Point {
  if (!image.value) return p
  return new Point(
    Math.min(Math.max(p.x, 0), image.value.width),
    Math.min(Math.max(p.y, 0), image.value.height)
  )
}

/**
 * Fabric 7 把 originX/originY 的默认值改成了 center（v6 是 left/top）。
 * 业务里 left/top 一律表示矩形左上角，这里必须显式固定，否则：
 * 画框会偏离鼠标半个宽高、存进库的坐标整体偏移半个框。
 */
function baseRectStyle() {
  return {
    originX: 'left' as const,
    originY: 'top' as const,
    fill: 'rgba(231, 76, 60, 0.12)',
    stroke: '#e74c3c',
    strokeWidth: 2,
    strokeUniform: true,
    lockRotation: true,
    cornerSize: 10,
    transparentCorners: false,
    cornerColor: '#e74c3c',
    borderColor: '#e74c3c'
  }
}

function startDraw(opt: PointerEventLike): void {
  const p = clampScenePoint(scenePointFromEvent(opt))
  startPoint = p
  drawing = true
  currentRect = new Rect({
    left: p.x,
    top: p.y,
    width: 0,
    height: 0,
    ...baseRectStyle(),
    selectable: false,
    evented: false
  }) as AnnoRect
  canvas!.add(currentRect)
  canvas!.requestRenderAll()
}

function finishDraw(): void {
  drawing = false
  if (!currentRect) return
  const rect = currentRect
  currentRect = null
  if (rect.width < MIN_RECT_PX || rect.height < MIN_RECT_PX) {
    canvas!.remove(rect)
    canvas!.requestRenderAll()
    return
  }
  clampObject(rect)
  rect.set({
    selectable: true,
    evented: true,
    categoryId: categories.value[0]?.id ?? null,
    note: ''
  })
  rect.setCoords()
  canvas!.setActiveObject(rect)
  canvas!.requestRenderAll()
  drawMode.value = false
  onSelection(rect)
  syncRectList()
}

/** 用原图像素坐标夹取，避免框被拖出图片边界后存进非法归一化值 */
function clampObject(obj: AnnoRect): void {
  if (!image.value) return
  const clamped = clampPixelRect(
    {
      left: obj.left,
      top: obj.top,
      width: obj.width * obj.scaleX,
      height: obj.height * obj.scaleY
    },
    { width: image.value.width, height: image.value.height }
  )
  obj.set({ left: clamped.left, top: clamped.top })
  obj.setCoords()
}

function onSelection(obj: FabricObject | undefined): void {
  if (!obj || obj === baseImage) {
    setActive(null)
    return
  }
  const rect = obj as AnnoRect
  setActive(rect)
  suppressNoteSync = true
  activeCategoryId.value = rect.categoryId ?? (categories.value[0]?.id ?? null)
  activeNote.value = rect.note || ''
  suppressNoteSync = false
}

function setActive(obj: AnnoRect | null): void {
  activeRect.value = obj
  if (!obj) {
    activeCategoryId.value = null
    activeNote.value = ''
  }
}

function applyCategory(id: number | null): void {
  if (!activeRect.value) return
  activeRect.value.categoryId = id
  syncRectList()
}

function applyNote(): void {
  if (suppressNoteSync || !activeRect.value) return
  activeRect.value.note = activeNote.value
  syncRectList()
}

function deleteActive(): void {
  if (!activeRect.value) return
  canvas!.remove(activeRect.value as unknown as FabricObject)
  setActive(null)
  canvas!.discardActiveObject()
  canvas!.requestRenderAll()
  syncRectList()
}

function removeByAnnoId(annoId: number): void {
  const obj = canvas?.getObjects().find((o) => (o as AnnoRect).annoId === annoId && o !== baseImage)
  if (obj) {
    canvas!.remove(obj)
    if (activeRect.value?.annoId === annoId) setActive(null)
    canvas!.discardActiveObject()
    canvas!.requestRenderAll()
    syncRectList()
  }
}

function selectRect(item: NormRectItem): void {
  const obj = canvas?.getObjects().find((o) => (o as AnnoRect).annoId === item.annoId)
  if (obj) {
    canvas!.setActiveObject(obj)
    canvas!.requestRenderAll()
    onSelection(obj)
  }
}

/** 给每个矩形分配稳定 id（仅前端使用），并同步右侧列表（归一化坐标） */
let rectSeq = 1
function syncRectList(): void {
  if (!canvas || !image.value) return
  const size = { width: image.value.width, height: image.value.height }
  const items: NormRectItem[] = canvas.getObjects()
    .filter((o) => o !== baseImage && o.type === 'rect')
    .map((o) => {
      const rect = o as AnnoRect
      if (!rect.annoId) rect.annoId = rectSeq++
      const norm = toNormRect(
        { left: rect.left, top: rect.top, width: rect.width * rect.scaleX, height: rect.height * rect.scaleY },
        size
      )
      return {
        annoId: rect.annoId,
        categoryId: rect.categoryId,
        note: rect.note || '',
        xNorm: norm.x,
        yNorm: norm.y,
        wNorm: norm.w,
        hNorm: norm.h
      }
    })
  rectList.value = items
}

function zoomBy(delta: number): void {
  if (!canvas) return
  userAdjustedView = true
  const zoom = Math.min(Math.max(canvas.getZoom() * (1 + delta), MIN_ZOOM), MAX_ZOOM)
  canvas.zoomToPoint(new Point(canvas.getWidth() / 2, canvas.getHeight() / 2), zoom)
  zoomPercent.value = zoom * 100
}

function resetZoom(): void {
  if (!canvas) return
  userAdjustedView = true
  canvas.setViewportTransform([1, 0, 0, 1, 0, 0])
  zoomPercent.value = 100
}

function fitView(): void {
  if (!canvas || !image.value) return
  const cw = canvas.getWidth()
  const ch = canvas.getHeight()
  const scale = Math.min(cw / image.value.width, ch / image.value.height) * 0.95
  canvas.setViewportTransform([
    scale, 0, 0, scale,
    (cw - image.value.width * scale) / 2,
    (ch - image.value.height * scale) / 2
  ])
  zoomPercent.value = scale * 100
}

function toggleDraw(): void {
  drawMode.value = !drawMode.value
  if (drawMode.value) {
    panMode.value = false
    canvas!.selection = false
    canvas!.discardActiveObject()
    setActive(null)
    canvas!.defaultCursor = 'crosshair'
  } else {
    canvas!.selection = true
    canvas!.defaultCursor = 'default'
  }
}

async function loadImage(): Promise<void> {
  if (!task.value || !canvas) return
  image.value = await getImage(task.value.imageId)
  const img = await FabricImage.fromURL(imageFileUrl(image.value.id))
  img.set({ left: 0, top: 0, originX: 'left', originY: 'top', selectable: false, evented: false })
  baseImage = img
  canvas.add(img)
  canvas.sendObjectToBack(img)
  fitView()
  canvas.requestRenderAll()
}

function addRectFromAnnotation(a: Annotation): void {
  if (!image.value || !canvas) return
  const pixel = toPixelRect({ x: a.xNorm, y: a.yNorm, w: a.wNorm, h: a.hNorm }, image.value)
  const rect = new Rect({
    left: pixel.left,
    top: pixel.top,
    width: pixel.width,
    height: pixel.height,
    ...baseRectStyle()
  }) as AnnoRect
  rect.set({ categoryId: a.categoryId, note: a.note || '', annoId: rectSeq++ })
  canvas.add(rect)
  rect.setCoords()
}

async function loadAnnotations(): Promise<void> {
  if (!task.value || !canvas) return
  canvas.getObjects().forEach((o) => {
    if (o !== baseImage) canvas!.remove(o)
  })
  setActive(null)
  const list = await listTaskAnnotations(taskId)
  list.forEach(addRectFromAnnotation)
  canvas.requestRenderAll()
  syncRectList()
  canvas.discardActiveObject()
}

function collectPayload(): AnnotationInput[] | null {
  if (!image.value || !canvas) return null
  const size = { width: image.value.width, height: image.value.height }
  const items: AnnotationInput[] = canvas.getObjects()
    .filter((o) => o !== baseImage && o.type === 'rect')
    .map((o) => {
      const rect = o as AnnoRect
      const norm = toNormRect(
        { left: rect.left, top: rect.top, width: rect.width * rect.scaleX, height: rect.height * rect.scaleY },
        size
      )
      return {
        categoryId: rect.categoryId || categories.value[0]?.id,
        x: norm.x,
        y: norm.y,
        w: norm.w,
        h: norm.h,
        imgWidth: size.width,
        imgHeight: size.height,
        note: rect.note || ''
      }
    })
  if (items.some((i) => !i.categoryId)) {
    ElMessage.warning('存在未选择缺陷类别的标注框')
    return null
  }
  if (items.some((i) => !isValidNormRect({ x: i.x, y: i.y, w: i.w, h: i.h }))) {
    ElMessage.warning('存在越界标注框，请调整后再保存')
    return null
  }
  return items
}

async function save(): Promise<boolean> {
  if (!editable.value) return false
  const items = collectPayload()
  if (!items) return false
  saving.value = true
  try {
    await saveTaskAnnotations(taskId, items)
    ElMessage.success(`已保存 ${items.length} 个标注`)
    await loadAnnotations()
    return true
  } finally {
    saving.value = false
  }
}

/** 提交/通过后锁定画布上的矩形，避免用户误以为还能编辑 */
function applyReadOnly(): void {
  if (!canvas) return
  canvas.getObjects().forEach((o) => {
    if (o !== baseImage) o.set({ selectable: editable.value, evented: editable.value })
  })
  if (!editable.value) {
    canvas.discardActiveObject()
    setActive(null)
  }
  canvas.requestRenderAll()
}

async function startWork(): Promise<void> {
  if (!task.value) return
  try {
    await ElMessageBox.confirm('开始后任务进入 IN_PROGRESS，可绘制并保存标注。', '开始标注', { type: 'info' })
  } catch {
    return
  }
  acting.value = true
  try {
    task.value = await startTask(taskId, { version: task.value.version, comment: '开始处理' })
    applyReadOnly()
    ElMessage.success('任务已进入标注中')
  } finally {
    acting.value = false
  }
}

async function submitReview(): Promise<void> {
  if (!task.value) return
  if (!rectCount.value) {
    ElMessage.warning('至少需要一个标注框才能提交审核')
    return
  }
  const saved = await save()
  if (!saved) return
  try {
    await ElMessageBox.confirm(
      `将提交 ${rectCount.value} 个标注框进入审核。提交后需等待审核，不能直接修改。`,
      '提交审核', { type: 'warning' })
  } catch {
    return
  }
  acting.value = true
  try {
    task.value = await submitTask(taskId, { version: task.value.version, comment: '标注完成，提交审核' })
    applyReadOnly()
    ElMessage.success('已提交审核')
  } finally {
    acting.value = false
  }
}

async function boot(): Promise<void> {
  loading.value = true
  ready.value = false
  errors.value = ''
  try {
    task.value = await getTask(taskId)
    categories.value = await listDefectCategories()
    await nextTick()
    initCanvas()
    await loadImage()
    await loadAnnotations()
    applyReadOnly()
    ready.value = true
  } catch (e) {
    const err = e as { response?: { data?: { message?: string } }; message?: string }
    errors.value = '加载失败：' + (err.response?.data?.message || err.message || '未知错误')
  } finally {
    loading.value = false
  }
}

onMounted(boot)

onBeforeUnmount(() => {
  window.removeEventListener('keydown', onKeyDown)
  window.removeEventListener('keyup', onKeyUp)
  window.removeEventListener('resize', resizeCanvas)
  if (resizeObserver) {
    resizeObserver.disconnect()
    resizeObserver = null
  }
  if (canvas) {
    canvas.dispose()
    canvas = null
  }
})
</script>

<style scoped>
.header { display: flex; justify-content: space-between; align-items: center; }
.status { display: flex; align-items: center; gap: 12px; }
.meta { color: #909399; font-size: 13px; }
.toolbar { display: flex; flex-wrap: wrap; gap: 10px; align-items: center; margin-bottom: 12px; }
.zoom { color: #606266; width: 56px; text-align: center; }
.body { display: flex; gap: 16px; height: calc(100vh - 330px); min-height: 480px; }
.canvas-wrap {
  flex: 1; position: relative; background: #202225; border-radius: 6px; overflow: hidden; min-width: 400px;
}
.canvas-wrap canvas { display: block; }
.error-tip { position: absolute; inset: 0; display: flex; align-items: center; justify-content: center; color: #f56c6c; }
.side { width: 300px; overflow-y: auto; border-left: 1px solid #ebeef5; padding-left: 12px; }
.side h4 { margin: 0 0 8px; }
.rect-item { border: 1px solid #ebeef5; border-radius: 6px; padding: 8px; margin-bottom: 8px; cursor: pointer; }
.rect-item.active { border-color: #409eff; background: #f0f7ff; }
.rect-title { display: flex; justify-content: space-between; font-size: 13px; }
.rect-sub { color: #909399; font-size: 12px; margin-top: 2px; }
.rect-note { color: #606266; font-size: 12px; margin-top: 4px; }
.tips { color: #909399; font-size: 12px; line-height: 1.8; }
</style>
