<template>
  <el-row :gutter="20">
    <el-col :span="6" v-for="card in cards" :key="card.title">
      <el-card>
        <div class="num">{{ card.value }}</div>
        <div class="label">{{ card.title }}</div>
      </el-card>
    </el-col>
  </el-row>
  <el-card style="margin-top: 20px">
    <template #header>缺陷类别分布（已通过审核）</template>
    <div ref="pieEl" class="chart" v-loading="loading" />
  </el-card>
</template>

<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref } from 'vue'
import * as echarts from 'echarts'
import { getDefectDistribution, getStatsOverview } from '../api'

interface OverviewCard {
  title: string
  value: number | string // 接口返回前用占位符
}

const loading = ref(false)
const cards = ref<OverviewCard[]>([
  { title: '图片总数', value: '-' },
  { title: '已审核', value: '-' },
  { title: '待审核', value: '-' },
  { title: '缺陷图片数', value: '-' }
])

const pieEl = ref<HTMLDivElement>()
let pieChart: echarts.ECharts | null = null

function resize(): void {
  pieChart?.resize()
}

onMounted(async () => {
  loading.value = true
  try {
    const s = await getStatsOverview()
    cards.value[0].value = s.totalImages
    cards.value[1].value = s.approved
    cards.value[2].value = s.pendingReview
    cards.value[3].value = s.defectImages
  } catch { /* 概览失败保留占位，不打断页面 */ }
  try {
    if (pieEl.value) {
      pieChart = echarts.init(pieEl.value)
      const dist = await getDefectDistribution()
      pieChart.setOption({
        tooltip: { trigger: 'item' },
        legend: { bottom: 0 },
        series: [{
          type: 'pie',
          radius: ['38%', '62%'],
          center: ['50%', '44%'],
          itemStyle: { borderRadius: 4, borderColor: '#fff', borderWidth: 2 },
          label: { formatter: '{b}: {c}' },
          data: dist.map((d) => ({ name: d.category, value: d.count }))
        }]
      })
      window.addEventListener('resize', resize)
    }
  } finally {
    loading.value = false
  }
})

onBeforeUnmount(() => {
  window.removeEventListener('resize', resize)
  pieChart?.dispose()
})
</script>

<style scoped>
.num { font-size: 28px; font-weight: bold; color: #409eff; }
.label { color: #909399; margin-top: 4px; }
.chart { height: 320px; }
</style>
