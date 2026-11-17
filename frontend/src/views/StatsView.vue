<template>
  <el-card v-loading="loading">
    <template #header>
      <div class="toolbar">
        <span>质量统计看板</span>
        <div class="spacer" />
        <el-radio-group v-model="days" size="small" @change="loadTrend">
          <el-radio-button :value="7">近 7 天</el-radio-button>
          <el-radio-button :value="14">近 14 天</el-radio-button>
          <el-radio-button :value="30">近 30 天</el-radio-button>
        </el-radio-group>
        <el-button size="small" @click="load">刷新</el-button>
      </div>
    </template>

    <div ref="trendEl" class="chart" />
    <el-divider content-position="left">缺陷类别分布（已通过审核）</el-divider>
    <div ref="distEl" class="chart" />
  </el-card>
</template>

<script setup>
import { onBeforeUnmount, onMounted, ref } from 'vue'
import * as echarts from 'echarts'
import { getDefectDistribution, getDefectTrend } from '../api'

const loading = ref(false)
const days = ref(14)
const trendEl = ref()
const distEl = ref()
let trendChart = null
let distChart = null

function resize() {
  trendChart?.resize()
  distChart?.resize()
}

async function loadTrend() {
  const trend = await getDefectTrend(days.value)
  trendChart.setOption({
    tooltip: { trigger: 'axis' },
    grid: { left: 40, right: 20, top: 30, bottom: 30 },
    xAxis: { type: 'category', data: trend.map((d) => d.date) },
    yAxis: { type: 'value', minInterval: 1 },
    series: [{
      name: '缺陷图片数',
      type: 'line',
      smooth: true,
      symbolSize: 7,
      areaStyle: { opacity: 0.12 },
      itemStyle: { color: '#409eff' },
      data: trend.map((d) => d.count)
    }]
  })
}

async function load() {
  loading.value = true
  try {
    await loadTrend()
    const dist = await getDefectDistribution()
    distChart.setOption({
      tooltip: { trigger: 'axis' },
      grid: { left: 40, right: 20, top: 30, bottom: 30 },
      xAxis: { type: 'category', data: dist.map((d) => d.category), axisLabel: { interval: 0 } },
      yAxis: { type: 'value', minInterval: 1 },
      series: [{
        name: '标注数',
        type: 'bar',
        barMaxWidth: 42,
        itemStyle: { color: '#e74c3c', borderRadius: [4, 4, 0, 0] },
        data: dist.map((d) => d.count)
      }]
    })
  } finally {
    loading.value = false
  }
}

onMounted(async () => {
  trendChart = echarts.init(trendEl.value)
  distChart = echarts.init(distEl.value)
  window.addEventListener('resize', resize)
  await load()
})

onBeforeUnmount(() => {
  window.removeEventListener('resize', resize)
  trendChart?.dispose()
  distChart?.dispose()
})
</script>

<style scoped>
.toolbar { display: flex; align-items: center; gap: 12px; font-weight: bold; }
.spacer { flex: 1; }
.chart { height: 300px; }
</style>
