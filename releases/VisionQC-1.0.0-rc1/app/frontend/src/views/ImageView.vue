<template>
  <el-card>
    <template #header>
      <div class="toolbar">
        <el-select v-model="batchId" placeholder="选择生产批次" style="width: 240px" @change="page=1; search=''; load()">
          <el-option v-for="b in batches" :key="b.id" :label="`${b.batchCode} / ${b.productType}`" :value="b.id" />
        </el-select>
        <el-button @click="load">刷新</el-button>
        <span class="hint">单张 ≤10MB，支持 JPG/PNG，同一批次重复文件自动去重</span>
      </div>
    </template>

    <el-empty v-if="!batchId" description="请先选择生产批次" />

    <template v-else>
      <details class="upload-fold"><summary>上传图片至当前批次</summary>
      <div class="upload-bar">
        <el-upload
          v-model:file-list="fileList"
          :auto-upload="false"
          multiple
          accept="image/jpeg,image/png"
          :limit="20"
          :on-exceed="onExceed"
          drag
          style="flex: 1"
        >
          <div class="el-upload__text">拖拽图片到此处，或 <em>点击选择</em></div>
          <template #tip>
            <div class="el-upload__tip">仅 jpg / png，单张最大 10MB</div>
          </template>
        </el-upload>
        <el-button type="primary" :loading="uploading" :disabled="!fileList.length" @click="doUpload">
          上传（{{ fileList.length }}）
        </el-button>
      </div>

      </details>
      <el-alert v-if="uploadSummary" :title="uploadSummary" :type="uploadError ? 'warning' : 'success'"
                show-icon :closable="false" style="margin: 12px 0" />

            <div class="gallery-controls">
        <div><strong>图片档案</strong><small>{{ total }} 张 · 当前页 {{ shownRows.length }} 张</small></div>
        <div class="gallery-actions">
          <el-input v-model="search" clearable placeholder="搜索当前页文件名" aria-label="搜索当前页文件名" size="small" />
          <el-radio-group v-model="viewMode" size="small" aria-label="图片显示方式">
            <el-radio-button value="grid">图册</el-radio-button><el-radio-button value="table">明细</el-radio-button>
          </el-radio-group>
        </div>
      </div>
      <div v-if="viewMode==='grid'" v-loading="loading" class="capture-grid">
        <article v-for="row in shownRows" :key="row.id">
          <button type="button" class="capture-img" :aria-label="'预览 '+row.originalName" @click="openPreview(row)">
            <img :src="imageFileUrl(row.id)" :alt="row.originalName" loading="lazy">
            <span v-if="row.referenceType" :data-ref="row.referenceType">{{ row.referenceType==='normal' ? '正常对照' : '参考缺陷' }}</span>
          </button>
          <div class="capture-body">
            <strong :title="row.originalName">{{ row.originalName }}</strong>
            <small>{{ row.width }} × {{ row.height }} · {{ (row.sizeBytes / 1024).toFixed(0) }} KB</small>
            <div><button type="button" @click="openPreview(row)">查看原图 ↗</button><el-button link type="danger" @click="remove(row)">删除</el-button></div>
          </div>
        </article>
      </div>
      <el-empty v-if="!loading&&!shownRows.length" :image-size="60" description="没有匹配图片" />
<el-table v-if="viewMode==='table'" :data="shownRows" v-loading="loading" border stripe>
        <el-table-column label="缩略图" width="110">
          <template #default="{ row }">
            <el-image :src="imageFileUrl(row.id)" fit="cover" style="width: 72px; height: 54px"
                      :preview-src-list="[imageFileUrl(row.id)]" preview-teleported />
          </template>
        </el-table-column>
        <el-table-column prop="originalName" label="文件名" show-overflow-tooltip />
        <el-table-column label="尺寸" width="130">
          <template #default="{ row }">{{ row.width }} × {{ row.height }}</template>
        </el-table-column>
        <el-table-column label="大小" width="100">
          <template #default="{ row }">{{ (row.sizeBytes / 1024).toFixed(1) }} KB</template>
        </el-table-column>
        <el-table-column prop="sha256" label="SHA-256" width="180" show-overflow-tooltip />
        <el-table-column label="状态" width="90">
          <template #default="{ row }">
            <el-tag :type="row.status === 'ACTIVE' ? 'success' : 'info'">{{ row.status }}</el-tag>
          </template>
        </el-table-column>
        <el-table-column label="操作" width="160">
          <template #default="{ row }">
            <el-button link type="primary"
                       @click="openPreview(row)">查看</el-button>
            <el-button link type="danger" @click="remove(row)">删除</el-button>
          </template>
        </el-table-column>
      </el-table>

      <el-pagination style="margin-top: 16px" background layout="total, prev, pager, next"
                     :total="total" :page-size="size" v-model:current-page="page" @current-change="load" />
    </template>

    <el-dialog v-model="previewVisible" title="图片预览" width="70%">
      <el-image v-if="previewId" :src="imageFileUrl(previewId)" fit="contain" style="width: 100%; max-height: 65vh" />
    </el-dialog>
  </el-card>
</template>

<script setup>
import { useRoute } from 'vue-router'
import { computed, onMounted, ref } from 'vue'
import { ElMessage, ElMessageBox } from 'element-plus'
import { listBatches } from '../api/batch'
import { uploadImages, listImages, deleteImage, imageFileUrl } from '../api/image'

const batches = ref([])
const route = useRoute()
const batchId = ref(Number(route.query.batch) || null)
const rows = ref([])
const viewMode = ref('grid')
const search = ref('')

const shownRows = computed(() => rows.value.filter(row => String(row.originalName||'').toLowerCase().includes(search.value.trim().toLowerCase())))
function openPreview(row) { previewId.value = row.id; previewVisible.value = true }
const total = ref(0)
const page = ref(1)
const size = 20
const loading = ref(false)
const uploading = ref(false)
const fileList = ref([])
const uploadSummary = ref('')
const uploadError = ref(false)
const previewVisible = ref(false)
const previewId = ref(null)

function onExceed() {
  ElMessage.warning('单次最多选择 20 张图片')
}

async function load() {
  if (!batchId.value) return
  loading.value = true
  try {
    const res = await listImages({ batchId: batchId.value, page: page.value - 1, size })
    rows.value = res.content
    total.value = res.totalElements
  } finally {
    loading.value = false
  }
}

async function doUpload() {
  const files = fileList.value.map((f) => f.raw).filter(Boolean)
  if (!files.length) return
  uploading.value = true
  uploadError.value = false
  try {
    const form = new FormData()
    files.forEach((f) => form.append('files', f))
    const results = await uploadImages(batchId.value, form)
    const ok = results.filter((r) => r.success).length
    const dup = results.filter((r) => r.duplicate).length
    const failed = results.filter((r) => !r.success)
    uploadError.value = failed.length > 0
    let msg = `成功 ${ok - dup} 张，重复 ${dup} 张`
    if (failed.length) msg += `，失败 ${failed.length} 张：` + failed.map((f) => `${f.originalName}(${f.message})`).join('；')
    uploadSummary.value = msg
    if (!failed.length) ElMessage.success('上传完成')
    fileList.value = []
    page.value = 1
    await load()
  } finally {
    uploading.value = false
  }
}

async function remove(row) {
  await ElMessageBox.confirm(`确认删除图片「${row.originalName}」？文件将保留用于追溯。`, '确认删除')
  await deleteImage(row.id)
  ElMessage.success('已删除')
  await load()
}

onMounted(async () => {
  const res = await listBatches({ page: 0, size: 100 })
  batches.value = res.content
  if (batches.value.length) {
    batchId.value = batches.value.some(b => b.id === batchId.value) ? batchId.value : batches.value[0].id
    await load()
  }
})
</script>

<style scoped>
.toolbar { display: flex; gap: 12px; align-items: center; }
.hint { color: #909399; font-size: 12px; }
.upload-bar { display: flex; gap: 16px; align-items: flex-start; margin-bottom: 8px; }
.gallery-controls{display:flex;gap:12px;justify-content:space-between;align-items:center;padding:10px 0 14px}.gallery-controls strong,.gallery-controls small{display:block}.gallery-controls small{margin-top:4px;font-size:11px;color:#667469}.gallery-actions{display:flex;gap:8px;align-items:center}.gallery-actions :deep(.el-input){width:170px}.gallery-actions :deep(.el-radio-group){flex-wrap:nowrap}.capture-grid{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:11px}.capture-grid article{border:1px solid #dde7de;border-radius:10px;overflow:hidden}.capture-img{border:0;width:100%;position:relative;display:block;padding:0;aspect-ratio:1.35;background:#24332f;cursor:zoom-in}.capture-img img{position:absolute;inset:0;width:100%;height:100%;object-fit:contain}.capture-img span{position:absolute;bottom:6px;left:6px;background:#f6e5d1;color:#815328;border-radius:4px;padding:3px 5px;font-size:10px}.capture-img span[data-ref=normal]{background:#dbead9;color:#325f44}.capture-body{padding:9px;min-width:0}.capture-body strong{white-space:nowrap;overflow:hidden;text-overflow:ellipsis;display:block;font-size:12px}.capture-body small{font:11px/1.8 ui-monospace,monospace;color:#64736a}.capture-body>div{display:flex;justify-content:space-between;align-items:center;gap:5px}.capture-body>div>button:first-child{background:none;border:0;color:#315b48;cursor:pointer;font-size:11px;padding:0}.capture-provenance{display:flex;flex-wrap:wrap;gap:9px;padding-block:8px;font-size:12px;color:#526358}.capture-provenance a{color:#315b48;text-decoration:underline}.upload-fold{border:1px dashed #c8d9cb;border-radius:8px;padding:8px 11px;margin:10px 0}.upload-fold summary{cursor:pointer;color:#315b48;font-size:13px;font-weight:700}.upload-fold .upload-bar{margin-top:12px}@media(max-width:1000px){.capture-grid{grid-template-columns:repeat(3,minmax(0,1fr))}}@media(max-width:630px){.capture-grid{grid-template-columns:repeat(2,minmax(0,1fr))}.gallery-controls{align-items:stretch;flex-direction:column}.gallery-actions :deep(.el-input){width:145px}}</style>
