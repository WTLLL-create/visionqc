<template>
  <section class="lot">
    <RouterLink to="/batches" class="lot-back">← 所有生产批次</RouterLink>
    <div v-if="error" role="alert" class="lot-warning">{{ error }} <button @click="load">重试</button></div>
    <header v-if="batch" class="lot-head">
      <div><p class="vqc-kicker">PRODUCTION LOT / {{ batch.id }}</p><h1>{{ batch.batchCode }}</h1><p>{{ batch.productType }} · {{ batch.deviceName || '设备未标注' }}<span v-if="batch.captureDate"> · {{ batch.captureDate }}</span></p></div>
      <div class="lot-actions"><el-tag :type="batch.status==='OPEN'?'success':'info'">{{ batch.status==='OPEN'?'开放':'已关闭' }}</el-tag><RouterLink v-if="auth.has('ADMIN')" :to="{name:'images',query:{batch:batchId}}">采集图片 ↗</RouterLink><RouterLink v-if="auth.has('ADMIN')" :to="{name:'myTasks',query:{batch:batchId}}">分配任务 ↗</RouterLink></div>
    </header>
    <div class="lot-body" v-loading="loading">
      <div class="lot-label"><h2>零件任务</h2><span>{{ total }} 条当前可见</span></div>
      <div class="lot-filters" aria-label="任务状态筛选">
        <button type="button" :aria-pressed="!statusFilter" @click="applyFilter('')">全部</button>
        <button v-for="(label,state) in labels" :key="state" type="button" :aria-pressed="statusFilter===state" @click="applyFilter(state)">{{ label }}</button>
      </div>
      <div v-if="rows.length" class="lot-grid">
        <article v-for="task in rows" :key="task.id">
          <div class="lot-preview">
            <img v-if="task.imageId && !imageErrors[task.id]" :src="imageFileUrl(task.imageId)" alt="零件采集图片" loading="lazy" @error="imageErrors[task.id]=true">
            <span v-else>无可用图片</span><small>IMG {{ task.imageId }}</small>
          </div>
          <div class="lot-card-body">
            <div><strong>任务 #{{ task.id }}</strong><span class="lot-chip" :data-state="task.status">{{ labels[task.status] || task.status }}</span></div>
            <p>{{ task.inspectorId ? '质检员 #' + task.inspectorId : '未分配质检员' }} · v{{ task.version ?? 0 }}</p>
            <RouterLink v-if="auth.has('INSPECTOR')" :to="{name:'annotate',params:{taskId:task.id}}">打开标注工作台 →</RouterLink>
            <RouterLink v-else-if="auth.has('REVIEWER')" :to="{name:'review',query:{batch:batchId,task:task.id}}">查看复核与历史 →</RouterLink>
            <RouterLink v-else :to="{name:'myTasks',query:{batch:batchId}}">{{ task.status==='NEW'?'分配质检员':'查看任务队列' }} →</RouterLink>
          </div>
        </article>
      </div>
      <el-empty v-else-if="!loading" :image-size="65" description="这个批次暂无当前角色可见的任务" />
      <el-pagination v-if="total>pageSize" style="margin-top:15px" background layout="total, prev, pager, next" v-model:current-page="page" :page-size="pageSize" :total="total" @current-change="loadTasks()"/>
    </div>
  </section>
</template>
<script setup>
import { computed, onMounted, ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import { useAuthStore } from '../stores/auth'
import { getBatch } from '../api/batch'
import { listTasks } from '../api/task'
import { imageFileUrl } from '../api/image'
const route=useRoute(),auth=useAuthStore(),batchId=computed(()=>Number(route.params.batchId))
const batch=ref(null),rows=ref([]),total=ref(0),page=ref(1),pageSize=12,loading=ref(false),error=ref(''),imageErrors=ref({}),statusFilter=ref('')
const labels={NEW:'未分配',ASSIGNED:'待标注',IN_PROGRESS:'标注中',SUBMITTED:'待复核',APPROVED:'已通过',REJECTED:'已驳回'}
let serial=0
async function loadTasks(includeBatch=false){
 const key=++serial;error.value='';loading.value=true
 try{const params={batchId:batchId.value,page:page.value-1,size:pageSize,...(statusFilter.value?{status:statusFilter.value}:{})};const [data,details]=await Promise.all([listTasks(params),includeBatch?getBatch(batchId.value):Promise.resolve(batch.value)]);if(key!==serial)return;rows.value=data.content??[];total.value=data.totalElements??0;batch.value=details;imageErrors.value={}}
 catch{if(key===serial){rows.value=[];total.value=0;error.value='暂时无法读取该批次或任务。'}}
 finally{if(key===serial)loading.value=false}
}
function applyFilter(state){statusFilter.value=state;page.value=1;return loadTasks()}
function load(){page.value=1;statusFilter.value='';return loadTasks(true)}
onMounted(load)
watch(batchId,load)
</script>
<style scoped>
.lot-back{font-size:12px;color:#37664e!important}.lot-warning{margin-top:14px;padding:12px;background:#fbeedb;border-radius:8px}.lot-head{display:flex;flex-wrap:wrap;align-items:end;justify-content:space-between;gap:13px;margin-top:15px;padding:23px;background:#fff;border:1px solid #dfe6dc;border-radius:13px}.lot-head h1{font-size:36px;margin:5px 0}.lot-head p:not(.vqc-kicker){color:#6c786e;margin:3px 0;font-size:13px}.lot-actions{display:flex;align-items:center;gap:7px;flex-wrap:wrap}.lot-actions a{font-size:12px;border-radius:7px;background:#e8efe6;padding:7px 9px;color:#365f49}.lot-body{margin-top:18px}.lot-label{display:flex;align-items:center;justify-content:space-between}.lot-label h2{font-size:19px;margin:0 0 10px}.lot-label span{color:#67736b;font-size:12px}.lot-grid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:12px}.lot-grid article{border:1px solid #dfe6dc;border-radius:11px;overflow:hidden;background:#fff}.lot-preview{aspect-ratio:1.75;display:grid;place-items:center;color:#cfdbd4;background:#263a32;position:relative}.lot-preview img{width:100%;height:100%;position:absolute;object-fit:contain}.lot-preview small{position:absolute;bottom:7px;left:8px;background:#172923;color:#d6e3d8;border-radius:4px;padding:3px 6px;font:10px monospace}.lot-card-body{padding:12px}.lot-card-body>div{display:flex;justify-content:space-between;align-items:center;gap:6px}.lot-card-body p{font-size:11px;color:#68776b;margin:5px 0 12px}.lot-card-body a{font-size:12px;color:#316047;font-weight:700}.lot-chip{font-size:11px;padding:3px 5px;background:#edf1ed;border-radius:5px;color:#4b5d51;white-space:nowrap}.lot-chip[data-state=SUBMITTED]{background:#fbefd9;color:#895a19}.lot-chip[data-state=APPROVED]{background:#e6f2e5;color:#356742}.lot-chip[data-state=REJECTED]{background:#faebe3;color:#974e37}@media(max-width:1000px){.lot-grid{grid-template-columns:repeat(2,minmax(0,1fr))}}@media(max-width:510px){.lot-grid{grid-template-columns:1fr}}
.lot-filters{display:flex;flex-wrap:wrap;gap:6px;margin-bottom:11px}.lot-filters button{background:#fff;color:#526658;border:1px solid #dce7de;padding:5px 8px;border-radius:6px;font:12px system-ui;cursor:pointer}.lot-filters button[aria-pressed=true]{background:#315b48;color:white;border-color:#315b48}
</style>
