<template>
  <section class="workbench" aria-labelledby="annotation-heading">
    <header class="workbench-head">
      <div>
        <button class="back-link" type="button" @click="goBack">← 返回所属批次</button>
        <p class="eyebrow">VISIONQC / INSPECTION</p>
        <h1 id="annotation-heading">缺陷标注工作台</h1>
        <div class="metadata">
          <span>任务 #{{ taskId }}</span>
          <span v-if="image" class="image-name" :title="image.originalName">{{ image.originalName }}</span>
          <span v-if="image">{{ image.width }} × {{ image.height }} px</span>
          <el-tag v-if="task" :type="statusMeta.type" effect="light" round>{{ statusMeta.label }}</el-tag>
        </div>
      </div>
      <div class="task-actions" role="group" aria-label="任务操作">
        <el-button v-if="task && ['ASSIGNED', 'REJECTED'].includes(task.status)" type="primary"
                   :loading="acting" :disabled="!ready || saving" @click="startWork">
          {{ task.status === 'REJECTED' ? '继续修改' : '开始标注' }}
        </el-button>
        <el-button v-if="editable" :loading="saving" :disabled="!ready || acting"
                   @click="save">保存标注</el-button>
        <el-button v-if="task?.status === 'IN_PROGRESS'" type="primary" :loading="acting"
                   :disabled="!ready || saving || !rectCount" @click="submitReview">提交审核</el-button>
        <span v-if="task && !editable" class="readonly">只读 · 可以查看标注</span>
      </div>
    </header>

    <div v-if="reworkNote" class="review-feedback" role="note">
      <strong>最近一次驳回意见</strong><span>{{ reworkNote.comment }}</span><small>{{ reworkNote.operatorName || '审核员' }}</small>
    </div>
    <div class="body">
      <section class="viewer" aria-labelledby="image-heading">
        <div class="viewer-toolbar" role="group" aria-label="画布工具">
          <div class="tool-group">
            <h2 id="image-heading">原图画布</h2>
            <el-button size="small" :type="drawMode ? 'primary' : 'default'" :aria-pressed="drawMode"
                       :disabled="!ready || !editable || saving || acting" @click="toggleDraw">矩形标注</el-button>
            <el-button size="small" :type="panMode ? 'primary' : 'default'" :aria-pressed="panMode"
                       :disabled="!ready" @click="togglePan">拖动图片</el-button>
          </div>
          <div class="tool-group">
            <el-button-group>
              <el-button size="small" aria-label="缩小" :disabled="!ready" @click="zoomBy(-0.2)">−</el-button>
              <el-button size="small" :disabled="!ready" title="重置为 100%" aria-label="重置为 100%" @click="resetZoom">{{ Math.round(zoomPercent) }}%</el-button>
              <el-button size="small" aria-label="放大" :disabled="!ready" @click="zoomBy(0.2)">＋</el-button>
            </el-button-group>
            <el-button size="small" :disabled="!ready" @click="fitView">适应窗口</el-button>
          </div>
        </div>
        <div class="canvas-wrap" ref="wrapEl" v-loading="loading" role="region" aria-label="原图画布">
          <canvas ref="canvasEl"></canvas>
          <div v-if="!loading && errors" class="error-tip" role="alert">
            <span>{{ errors }}</span>
            <el-button size="small" @click="retryLoad">重试</el-button>
          </div>
        </div>
        <div class="viewer-footer">
          <span>{{ drawMode ? '在图上拖拽，框选缺陷' : panMode ? '按住鼠标拖动图片' : '滚轮缩放 · Alt 或空格 + 拖拽平移' }}</span>
          <span v-if="editable">选中标注后可按 Delete 删除</span>
        </div>
      </section>

      <aside class="side" aria-label="标注检查器">
        <div class="side-head">
          <div>
            <p class="eyebrow">ANNOTATIONS</p>
            <h2>缺陷标注 <span class="count">{{ rectCount }}</span></h2>
          </div>
          <el-button v-if="editable" link :disabled="!ready || saving || acting" @click="reloadAnnotations">重新加载</el-button>
        </div>
        <div class="rect-list">
          <div v-if="!rectList.length" class="empty">
            <strong>暂无标注</strong>
            <span>{{ editable ? '点击「矩形标注」，在原图上框选缺陷。' : '该任务没有可显示的标注。' }}</span>
          </div>
          <button v-for="(item, idx) in rectList" :key="item.id" type="button" class="rect-item"
                  :class="{ active: item.id === activeRect?.id }" :aria-pressed="item.id === activeRect?.id"
                  @click="selectRect(item)">
            <span class="rect-index">{{ String(idx + 1).padStart(2, '0') }}</span>
            <span class="rect-copy">
              <strong>{{ categoryName(item.categoryId) }}</strong>
              <small>{{ item.note || '无备注' }}</small>
            </span>
          </button>
        </div>

        <section class="inspector" aria-label="选中标注详情">
          <h3>选中项详情</h3>
          <template v-if="activeRect">
            <label class="field">
              <span>缺陷类别</span>
              <el-select v-model="activeCategoryId" aria-label="缺陷类别" placeholder="选择缺陷类别"
                         :disabled="!editable || saving || acting" @change="applyCategory">
                <el-option v-for="c in categories" :key="c.id" :label="c.name" :value="c.id" />
              </el-select>
            </label>
            <label class="field">
              <span>备注</span>
              <el-input v-model="activeNote" aria-label="备注" type="textarea" :rows="2"
                        placeholder="描述缺陷位置或特征" :disabled="!editable || saving || acting" @input="applyNote" />
            </label>
            <p v-if="selectedItem" class="coordinates">
              x {{ selectedItem.xNorm.toFixed(3) }} · y {{ selectedItem.yNorm.toFixed(3) }}<br>
              w {{ selectedItem.wNorm.toFixed(3) }} · h {{ selectedItem.hNorm.toFixed(3) }}
            </p>
            <el-button v-if="editable" link type="danger" :disabled="saving || acting" @click="deleteActive">删除此标注</el-button>
          </template>
          <p v-else class="muted">选择列表或画布上的标注，查看类别、备注与坐标。</p>
        </section>
      </aside>
    </div>
  </section>
</template>

<script setup>
import { computed, nextTick, onBeforeUnmount, onMounted, ref, shallowRef } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { ElMessage, ElMessageBox } from 'element-plus'
import { Canvas, FabricImage, Rect, Point } from 'fabric'
import { getTask, listTaskAnnotations, saveTaskAnnotations, listDefectCategories, listTaskHistory, startTask, submitTask } from '../api/task'
import { getImage, imageFileUrl } from '../api/image'

const route = useRoute()
const router = useRouter()
const taskId = Number(route.params.taskId)

const wrapEl = ref()
const canvasEl = ref()
const loading = ref(false)
const saving = ref(false)
const acting = ref(false)
const errors = ref('')
const task = ref(null)
const reworkNote = ref(null)
const image = ref(null)
const categories = ref([])
const rectList = ref([])
const rectCount = computed(() => rectList.value.length)
const zoomPercent = ref(100)
const drawMode = ref(false)
const panMode = ref(false)
const activeRect = shallowRef(null)
const activeCategoryId = ref(null)
const activeNote = ref('')
const editable = computed(() => task.value && ['NEW', 'ASSIGNED', 'IN_PROGRESS', 'REJECTED'].includes(task.value.status))

const ready = computed(() => !loading.value && !errors.value && Boolean(image.value))
const selectedItem = computed(() => rectList.value.find((item) => item.id === activeRect.value?.id))
const statuses = {
  NEW: { label: '待分配', type: 'info' },
  ASSIGNED: { label: '待标注', type: 'info' },
  IN_PROGRESS: { label: '标注中', type: 'primary' },
  SUBMITTED: { label: '已提交 · 待审核', type: 'warning' },
  APPROVED: { label: '审核通过', type: 'success' },
  REJECTED: { label: '已驳回 · 待修改', type: 'danger' }
}
const statusMeta = computed(() => statuses[task.value?.status] ?? { label: task.value?.status ?? '正在加载', type: 'info' })
let canvas = null
let baseImage = null
let drawing = false
let startPoint = null
let currentRect = null
let panning = false
let lastPan = null
let spaceDown = false
let suppressNoteSync = false

const categoryMap = computed(() => Object.fromEntries(categories.value.map((c) => [c.id, c.name])))

function categoryName(id) {
  return categoryMap.value[id] || `类别#${id}`
}

function goBack() {
  if (image.value?.batchId) router.push({name:'batchDetail',params:{batchId:image.value.batchId}})
  else router.push({name:'myTasks'})
}

function initCanvas() {
  canvas = new Canvas(canvasEl.value, {
    backgroundColor: '#152333',
    preserveObjectStacking: true,
    selection: true
  })
  resizeCanvas()
  bindEvents()
}

function resizeCanvas() {
  if (!canvas || !wrapEl.value) return
  const w = Math.max(wrapEl.value.clientWidth, 1)
  const h = Math.max(wrapEl.value.clientHeight, 1)
  canvas.setDimensions({ width: w, height: h })
}

function bindEvents() {
  canvas.on('mouse:wheel', (opt) => {
    const e = opt.e
    e.preventDefault()
    e.stopPropagation()
    const factor = 1 - e.deltaY / 500
    let zoom = canvas.getZoom() * factor
    zoom = Math.min(Math.max(zoom, 0.05), 5)
    canvas.zoomToPoint(new Point(e.offsetX, e.offsetY), zoom)
    zoomPercent.value = zoom * 100
  })

  canvas.on('mouse:down', (opt) => {
    const e = opt.e
    if (panMode.value || spaceDown || e.altKey || e.button === 1) {
      panning = true
      lastPan = { x: e.clientX, y: e.clientY }
      canvas.selection = false
      canvas.discardActiveObject()
      suppressNoteSync = true
      setActive(null)
      suppressNoteSync = false
      return
    }
    if (drawMode.value && editable.value && !opt.target) {
      startDraw(opt)
    }
  })

  canvas.on('mouse:move', (opt) => {
    const e = opt.e
    if (panning && lastPan) {
      const vpt = canvas.viewportTransform
      vpt[4] += e.clientX - lastPan.x
      vpt[5] += e.clientY - lastPan.y
      canvas.setViewportTransform(vpt)
      lastPan = { x: e.clientX, y: e.clientY }
      return
    }
    if (drawing && currentRect) {
      const p = clampScenePoint(scenePointFromOpt(opt))
      const left = Math.min(startPoint.x, p.x)
      const top = Math.min(startPoint.y, p.y)
      currentRect.set({
        left,
        top,
        width: Math.abs(p.x - startPoint.x),
        height: Math.abs(p.y - startPoint.y)
      })
      currentRect.setCoords()
      canvas.requestRenderAll()
    }
  })

  canvas.on('mouse:up', () => {
    if (panning) {
      panning = false
      lastPan = null
      canvas.selection = true
      return
    }
    if (drawing && currentRect) {
      finishDraw()
    }
  })

  canvas.on('selection:created', (opt) => onSelection(opt.selected?.[0]))
  canvas.on('selection:updated', (opt) => onSelection(opt.selected?.[0]))
  canvas.on('selection:cleared', () => {
    if (!suppressNoteSync) setActive(null)
  })

  canvas.on('object:modified', (opt) => {
    if (opt.target && opt.target !== baseImage) {
      clampObject(opt.target)
      syncRectList()
    }
  })

  window.addEventListener('keydown', onKeyDown)
  window.addEventListener('keyup', onKeyUp)
  window.addEventListener('resize', resizeCanvas)
}

function togglePan() {
  if (!canvas) return
  if (drawMode.value) toggleDraw()
  panMode.value = !panMode.value
  canvas.defaultCursor = panMode.value ? 'grab' : 'default'
}

function retryLoad() {
  router.go(0)
}

async function reloadAnnotations() {
  try {
    await ElMessageBox.confirm('从服务器重新载入，未保存的标注修改将丢失。', '重新加载标注', { type: 'warning' })
  } catch { return }
  try {
    await loadAnnotations()
  } catch {
    ElMessage.error('未能重新加载标注，请稍后重试')
  }
}

function onKeyDown(e) {
  if (!canvas || e.defaultPrevented || e.isComposing) return
  const target = e.target
  if (target instanceof HTMLElement &&
      (target.isContentEditable || target.closest('input, textarea, select, button, [role="combobox"]'))) return
  if (e.code === 'Space') {
    e.preventDefault(); spaceDown = true
    canvas.defaultCursor = 'grab'
  }
  if ((e.key === 'Delete' || e.key === 'Backspace') && activeRect.value && editable.value && !saving.value && !acting.value) {
    e.preventDefault()
    deleteActive()
  }
}

function onKeyUp(e) {
  if (e.code === 'Space') {
    spaceDown = false
    canvas.defaultCursor = panMode.value ? 'grab' : drawMode.value ? 'crosshair' : 'default'
  }
}

function scenePointFromOpt(opt) {
  // Fabric v6/v7 事件对象自带 scenePoint（图像坐标系，不含缩放/平移）
  if (opt?.scenePoint) return { x: opt.scenePoint.x, y: opt.scenePoint.y }
  const e = opt?.e || opt
  const r = canvas.upperCanvasEl.getBoundingClientRect()
  const vpt = canvas.viewportTransform
  return {
    x: (e.clientX - r.left - vpt[4]) / vpt[0],
    y: (e.clientY - r.top - vpt[5]) / vpt[3]
  }
}

function clampScenePoint(p) {
  if (!image.value) return p
  return {
    x: Math.min(Math.max(p.x, 0), image.value.width),
    y: Math.min(Math.max(p.y, 0), image.value.height)
  }
}

function startDraw(opt) {
  const p = clampScenePoint(scenePointFromOpt(opt))
  startPoint = p
  drawing = true
  currentRect = new Rect({
    left: p.x,
    top: p.y,
    width: 0,
    height: 0,
    fill: 'rgba(231, 76, 60, 0.12)',
    stroke: '#e74c3c',
    strokeWidth: 2,
    strokeUniform: true,
    lockRotation: true,
    selectable: false,
    evented: false,
    cornerSize: 10,
    transparentCorners: false,
    cornerColor: '#e74c3c',
    borderColor: '#e74c3c'
  })
  canvas.add(currentRect)
  canvas.requestRenderAll()
}

function finishDraw() {
  drawing = false
  if (!currentRect) return
  const rect = currentRect
  currentRect = null
  if (rect.width < 4 || rect.height < 4) {
    canvas.remove(rect)
    canvas.requestRenderAll()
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
  canvas.setActiveObject(rect)
  canvas.requestRenderAll()
  drawMode.value = false
  onSelection(rect)
  syncRectList()
}

function clampObject(obj) {
  if (!image.value) return
  const w = obj.width * obj.scaleX
  const h = obj.height * obj.scaleY
  let left = obj.left
  let top = obj.top
  if (left < 0) left = 0
  if (top < 0) top = 0
  if (left + w > image.value.width) left = image.value.width - w
  if (top + h > image.value.height) top = image.value.height - h
  obj.set({ left, top })
  obj.setCoords()
}

function onSelection(obj) {
  if (!obj || obj === baseImage) {
    setActive(null)
    return
  }
  setActive(obj)
  suppressNoteSync = true
  activeCategoryId.value = obj.categoryId ?? (categories.value[0]?.id ?? null)
  activeNote.value = obj.note || ''
  suppressNoteSync = false
}

function setActive(obj) {
  activeRect.value = obj || null
  if (!obj) {
    activeCategoryId.value = null
    activeNote.value = ''
  }
}

function applyCategory(id) {
  if (!activeRect.value) return
  activeRect.value.categoryId = id
  syncRectList()
}

function applyNote() {
  if (suppressNoteSync || !activeRect.value) return
  activeRect.value.note = activeNote.value
  syncRectList()
}

function deleteActive() {
  if (!activeRect.value) return
  canvas.remove(activeRect.value)
  setActive(null)
  canvas.discardActiveObject()
  canvas.requestRenderAll()
  syncRectList()
}

function removeById(id) {
  const obj = canvas.getObjects().find((o) => o.id === id && o !== baseImage)
  if (obj) {
    canvas.remove(obj)
    if (activeRect.value?.id === id) setActive(null)
    canvas.discardActiveObject()
    canvas.requestRenderAll()
    syncRectList()
  }
}

function selectRect(item) {
  const obj = canvas.getObjects().find((o) => o.id === item.id)
  if (obj) {
    if (editable.value) canvas.setActiveObject(obj)
    canvas.requestRenderAll()
    onSelection(obj)
  }
}

/** 给每个矩形分配稳定 id（仅前端使用），并同步右侧列表 */
let rectSeq = 1
function syncRectList() {
  if (!canvas || !image.value) return
  const items = canvas.getObjects()
    .filter((o) => o !== baseImage && o.type === 'rect')
    .map((o) => {
      if (!o.id) o.id = rectSeq++
      return {
        id: o.id,
        categoryId: o.categoryId,
        note: o.note || '',
        xNorm: o.left / image.value.width,
        yNorm: o.top / image.value.height,
        wNorm: (o.width * o.scaleX) / image.value.width,
        hNorm: (o.height * o.scaleY) / image.value.height
      }
    })
  rectList.value = items
}

function zoomBy(delta) {
  const zoom = Math.min(Math.max(canvas.getZoom() * (1 + delta), 0.05), 5)
  canvas.zoomToPoint(new Point(canvas.getWidth() / 2, canvas.getHeight() / 2), zoom)
  zoomPercent.value = zoom * 100
}

function resetZoom() {
  canvas.setViewportTransform([1, 0, 0, 1, 0, 0])
  zoomPercent.value = 100
}

function fitView() {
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

function toggleDraw() {
  drawMode.value = !drawMode.value
  if (drawMode.value) {
    panMode.value = false
    canvas.selection = false
    canvas.discardActiveObject()
    setActive(null)
    canvas.defaultCursor = 'crosshair'
  } else {
    canvas.selection = true
    canvas.defaultCursor = panMode.value ? 'grab' : drawMode.value ? 'crosshair' : 'default'
  }
}

async function loadImage() {
  if (!task.value) return
  image.value = await getImage(task.value.imageId)
  const img = await FabricImage.fromURL(imageFileUrl(image.value.id))
  img.set({ left: 0, top: 0, originX: 'left', originY: 'top', selectable: false, evented: false })
  baseImage = img
  canvas.add(img)
  canvas.sendObjectToBack(img)
  fitView()
  canvas.requestRenderAll()
}

function addRectFromAnnotation(a) {
  if (!image.value) return
  const rect = new Rect({
    left: a.xNorm * image.value.width,
    top: a.yNorm * image.value.height,
    width: a.wNorm * image.value.width,
    height: a.hNorm * image.value.height,
    fill: 'rgba(231, 76, 60, 0.12)',
    stroke: '#e74c3c',
    strokeWidth: 2,
    strokeUniform: true,
    lockRotation: true,
    cornerSize: 10,
    transparentCorners: false,
    cornerColor: '#e74c3c',
    borderColor: '#e74c3c'
  })
  rect.set({ categoryId: a.categoryId, note: a.note || '', id: rectSeq++ })
  canvas.add(rect)
  rect.setCoords()
}

async function loadAnnotations() {
  if (!task.value) return
  // 先读取再替换，接口失败时保留当前标注。
  const list = await listTaskAnnotations(taskId)
  canvas.getObjects().forEach((o) => {
    if (o !== baseImage) canvas.remove(o)
  })
  setActive(null)
  list.forEach(addRectFromAnnotation)
  canvas.requestRenderAll()
  syncRectList()
  canvas.discardActiveObject()
}

async function save() {
  if (!editable.value || !canvas || !image.value || saving.value || acting.value) return false
  const items = canvas.getObjects()
    .filter((o) => o !== baseImage && o.type === 'rect')
    .map((o) => ({
      categoryId: o.categoryId || categories.value[0]?.id,
      x: round6(o.left / image.value.width),
      y: round6(o.top / image.value.height),
      w: round6((o.width * o.scaleX) / image.value.width),
      h: round6((o.height * o.scaleY) / image.value.height),
      imgWidth: image.value.width,
      imgHeight: image.value.height,
      note: o.note || ''
    }))
  if (items.some((i) => !i.categoryId)) {
    ElMessage.warning('存在未选择缺陷类别的标注框')
    return false
  }
  if (items.some((i) => i.x + i.w > 1.000001 || i.y + i.h > 1.000001 || i.w <= 0 || i.h <= 0)) {
    ElMessage.warning('存在越界标注框，请调整后再保存')
    return false
  }
  saving.value = true
  try {
    await saveTaskAnnotations(taskId, items)
    ElMessage.success(`已保存 ${items.length} 个标注`)
    try {
      await loadAnnotations()
    } catch {
      ElMessage.warning('标注已保存，列表暂未刷新')
    }
    return true
  } catch {
    ElMessage.error('未能保存标注，请重试')
    return false
  } finally {
    saving.value = false
  }
}

/** 提交/通过后锁定画布上的矩形，避免用户误以为还能编辑 */
function applyReadOnly() {
  if (!canvas) return
  canvas.getObjects().forEach((o) => {
    if (o !== baseImage) o.set({ selectable: editable.value, evented: editable.value })
  })
  if (!editable.value) {
    drawMode.value = false
    panMode.value = false
    canvas.selection = false
    canvas.defaultCursor = 'default'
    canvas.discardActiveObject()
    setActive(null)
  }
  canvas.requestRenderAll()
}

async function startWork() {
  try {
    await ElMessageBox.confirm('开始后任务进入 IN_PROGRESS，可绘制并保存标注。', '开始标注', { type: 'info' })
  } catch { return }
  acting.value = true
  try {
    task.value = await startTask(taskId, { version: task.value.version, comment: '开始处理' })
    applyReadOnly()
    ElMessage.success('任务已进入标注中')
  } finally {
    acting.value = false
  }
}

async function submitReview() {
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
  } catch { return }
  acting.value = true
  try {
    task.value = await submitTask(taskId, { version: task.value.version, comment: '标注完成，提交审核' })
    applyReadOnly()
    ElMessage.success('已提交审核')
  } finally {
    acting.value = false
  }
}

function round6(v) {
  return Math.round(v * 1e6) / 1e6
}

async function boot() {
  loading.value = true
  errors.value = ''
  try {
    task.value = await getTask(taskId)
    if (['REJECTED', 'IN_PROGRESS'].includes(task.value.status)) {
      listTaskHistory(taskId).then(rows => {
        reworkNote.value = [...rows].reverse().find(x => x.action === 'REJECT' && x.comment) || null
      }).catch(() => {})
    }
    categories.value = await listDefectCategories()
    await nextTick()
    initCanvas()
    await loadImage()
    await loadAnnotations()
    applyReadOnly()
  } catch (e) {
    errors.value = '加载失败：' + (e?.response?.data?.message || e.message || '未知错误')
  } finally {
    loading.value = false
  }
}

onMounted(boot)

onBeforeUnmount(() => {
  window.removeEventListener('keydown', onKeyDown)
  window.removeEventListener('keyup', onKeyUp)
  window.removeEventListener('resize', resizeCanvas)
  if (canvas) {
    canvas.dispose()
    canvas = null
  }
})
</script>

<style scoped>
.workbench { --ink: #142033; --muted: #5c6a7c; --line: #dce4ee; --accent: #315b48; color: var(--ink); max-width: 1680px; margin-inline: auto; }
.workbench-head { display: flex; align-items: flex-end; justify-content: space-between; gap: 18px; padding: 4px 0 23px; }
.workbench-head > div:first-child { min-width: 0; }
.back-link { border: 0; background: none; color: var(--accent); padding: 0; cursor: pointer; font: inherit; font-size: 13px; margin-bottom: 16px; }
.eyebrow { font: 700 11px/1.4 ui-monospace, monospace; letter-spacing: .12em; color: var(--accent); margin: 0 0 7px; }
h1, h2, h3 { margin: 0; }
h1 { font-size: clamp(24px, 2.5vw, 32px); letter-spacing: -.035em; line-height: 1.18; }
h2 { font-size: 16px; font-weight: 700; }
h3 { font-size: 14px; }
.metadata, .task-actions, .tool-group { display: flex; flex-wrap: wrap; align-items: center; gap: 9px; }
.metadata { margin-top: 12px; font-size: 12px; color: var(--muted); }
.image-name { max-width: min(260px, 100%); overflow: hidden; white-space: nowrap; text-overflow: ellipsis; }
.task-actions { justify-content: flex-end; flex-shrink: 0; }
.task-actions :deep(.el-button + .el-button), .tool-group > :deep(.el-button + .el-button) { margin-left: 0; }
.readonly { font-size: 12px; color: var(--muted); background: #edf2f7; border-radius: 6px; padding: 8px 10px; }
.body { display: grid; grid-template-columns: minmax(0, 1fr) minmax(238px, 290px); gap: 14px; align-items: start; }
.viewer, .side { min-width: 0; background: #fff; border: 1px solid var(--line); border-radius: 13px; overflow: hidden; }
.viewer-toolbar { display: flex; justify-content: space-between; flex-wrap: wrap; gap: 12px; align-items: center; padding: 11px 13px; }
.viewer-toolbar h2 { font-size: 13px; margin-right: 4px; }
.canvas-wrap { position: relative; background: #152333; overflow: hidden; height: clamp(400px, calc(100vh - 310px), 760px); }
.canvas-wrap canvas { display: block; }
.error-tip { position: absolute; inset: 0; display: flex; flex-direction: column; gap: 12px; align-items: center; justify-content: center; color: #ffd1cd; background: #152333; padding: 16px; text-align: center; }
.viewer-footer { display: flex; flex-wrap: wrap; justify-content: space-between; gap: 5px 12px; padding: 10px 13px; font-size: 11px; color: var(--muted); }
.side-head { display: flex; justify-content: space-between; align-items: center; gap: 8px; padding: 16px; border-bottom: 1px solid var(--line); }
.count { display: inline-block; min-width: 22px; padding: 2px 5px; text-align: center; border-radius: 6px; margin-left: 3px; background: #eaf3fd; color: var(--accent); font: 700 12px/1.5 ui-monospace, monospace; }
.rect-list { max-height: 255px; overflow-y: auto; display: grid; gap: 6px; padding: 9px; }
.rect-item { display: flex; gap: 9px; align-items: center; min-width: 0; width: 100%; text-align: left; color: var(--ink); border: 1px solid transparent; border-radius: 8px; padding: 8px; background: #f4f7fb; cursor: pointer; font: inherit; }
.rect-item:hover { border-color: #a6bbd3; }
.rect-item.active { border-color: #518dc8; background: #eaf3fd; }
.rect-index { font: 700 12px ui-monospace, monospace; min-width: 28px; text-align: center; padding: 6px 2px; border-radius: 5px; background: #fff; color: var(--accent); }
.rect-copy { min-width: 0; display: grid; gap: 3px; }
.rect-copy strong, .rect-copy small { overflow: hidden; white-space: nowrap; text-overflow: ellipsis; }
.rect-copy strong { font-size: 13px; }
.rect-copy small, .muted, .empty span { font-size: 12px; color: var(--muted); }
.empty { display: grid; gap: 6px; padding: 13px 7px; font-size: 13px; }
.inspector { border-top: 1px solid var(--line); padding: 15px 16px; }
.field { display: grid; gap: 5px; color: var(--muted); font-size: 12px; margin: 12px 0; }
.field :deep(.el-select) { width: 100%; }
.coordinates { font: 11px/1.7 ui-monospace, monospace; color: var(--muted); margin: 8px 0 3px; }
.back-link:focus-visible, .rect-item:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
@media (max-width: 1100px) {
  .body { grid-template-columns: minmax(0, 1fr) minmax(220px, 255px); }
  .workbench-head { align-items: flex-start; flex-direction: column; gap: 12px; }
  .task-actions { justify-content: flex-start; }
}
@media (max-width: 920px) {
  .body { grid-template-columns: minmax(0, 1fr); }
  .canvas-wrap { height: clamp(275px, 48vh, 490px); }
}
.review-feedback{display:flex;flex-wrap:wrap;align-items:center;gap:10px;background:#fbf0de;color:#744c24;border:1px solid #eaddc5;border-radius:8px;padding:10px 12px;font-size:13px;margin-bottom:12px}.review-feedback small{margin-left:auto}
</style>
