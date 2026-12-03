<template>
  <div class="vqc-shell">
    <aside class="vqc-rail">
      <RouterLink to="/" class="vqc-brand" aria-label="VisionQC 首页">
        <span class="vqc-mark"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7"><path d="M8 3H3v5m13-5h5v5M3 16v5h5m13-5v5h-5M8 12l3 3 5-6"/></svg></span>
        <span>Vision<span class="mark-accent">QC</span><small>QUALITY OPERATIONS</small></span>
      </RouterLink>
      <nav aria-label="VisionQC 导航">
        <div v-for="group in groups" :key="group.label" class="vqc-nav-group">
          <p>{{ group.label }}</p>
          <RouterLink v-for="item in group.items" :key="item.to" :to="item.to" :class="{ active: section === item.to }" :aria-current="section === item.to ? 'page' : undefined">
            <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path :d="icons[item.icon]" /></svg><span>{{ item.label }}</span>
          </RouterLink>
        </div>
      </nav>
      <div class="vqc-rail-foot"><i/> 质量作业 · 工作区</div>
    </aside>
    <div class="vqc-main">
      <header class="vqc-top">
        <div class="vqc-crumb">工作区 <span>/</span> <strong>{{ pageTitle }}</strong></div>
        <div class="vqc-account">
          <span class="vqc-avatar">{{ (auth.user?.displayName || 'V').slice(0, 1) }}</span>
          <div><strong>{{ auth.user?.displayName || '当前用户' }}</strong><small>{{ auth.roles.map(r => roleNames[r] || r).join(' / ') }}</small></div>
          <button type="button" @click="onLogout">退出</button>
        </div>
      </header>
      <main class="vqc-stage">
        <div v-if="hasSectionIntro" class="vqc-pagehead"><p class="vqc-kicker">{{ intro[0] }}</p><h1>{{ pageTitle }}</h1><p>{{ intro[1] }}</p></div>
        <RouterView />
      </main>
    </div>
  </div>
</template>
<script setup>
import { computed } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useAuthStore } from '../stores/auth'
import { logout } from '../api/auth'
const route = useRoute(), router = useRouter(), auth = useAuthStore()
const roleNames = { ADMIN:'管理员', INSPECTOR:'质检员', REVIEWER:'审核员' }
const benchmarkEnabled = true
const icons = {
  grid:'M3 3h7v7H3z M14 3h7v7h-7z M3 14h7v7H3z M14 14h7v7h-7z',
  layers:'m12 3 9 5-9 5-9-5 9-5Zm-9 9 9 5 9-5m-18 4 9 5 9-5',
  image:'M4 4h16v16H4z M4 16l5-5 4 4 3-3 4 4m-4-7h.01',
  task:'M8 5H4v16h16V5h-4M8 3h8v5H8zm1 12 2 2 4-4',
  check:'M3 12s3-6 9-6 9 6 9 6-3 6-9 6-9-6-9-6Zm6 0 2 2 4-4',
  time:'M3 12a9 9 0 1 0 3-7m-3-2v5h5m4 0v5l3 2',
  device:'M4 4h16v12H4z M8 20h8m-4-4v4M7 12l2-3 3 4 3-5 2 2',
  stats:'M4 4v16h16M8 16v-5m4 5V7m4 9v-7'
}
const groups = computed(() => [
 { label:'总览', items:[{to:'/',label:'运营总览',icon:'grid'}, ...((auth.has('ADMIN')||auth.has('REVIEWER'))?[{to:'/stats',label:'质量统计',icon:'stats'}]:[]), ...(benchmarkEnabled?[{to:'/samples',label:'公开样本库',icon:'image'},{to:'/benchmark',label:'正确率盲测',icon:'check'}]:[])] },
 { label:'质检作业', items:[
   {to:'/batches',label:'生产批次',icon:'layers'},
   ...(auth.has('ADMIN')?[{to:'/images',label:'采集图片',icon:'image'}]:[]),
   ...((auth.has('ADMIN')||auth.has('INSPECTOR'))?[{to:'/my-tasks',label:auth.has('ADMIN')?'任务分配':'我的质检任务',icon:'task'}]:[]),
   ...((auth.has('ADMIN')||auth.has('REVIEWER'))?[{to:'/review',label:'审核工作台',icon:'check'},{to:'/review-history',label:'审核追溯',icon:'time'}]:[])
 ] },
 ...(auth.has('ADMIN')?[{label:'基础设置',items:[{to:'/devices',label:'设备管理',icon:'device'},{to:'/accounts',label:'人员管理',icon:'task'}]}]:[])
])
const section = computed(() => route.name==='annotate'?'/my-tasks':route.name==='batchDetail'?'/batches':route.path)
const pageTitle = computed(() => route.name==='annotate'?'缺陷标注':route.name==='batchDetail'?'批次详情':groups.value.flatMap(g=>g.items).find(x=>x.to===section.value)?.label || 'VisionQC')
const intros = {
 devices:['01 / EQUIPMENT','管理相机与质检工位，停用设备不影响历史追溯。'],
 batches:['02 / PRODUCTION LOTS','从生产批次追踪零件图片与质检进度。'],
 images:['03 / IMAGE INTAKE','按批次上传、预览并管理用于质检的原始图片。'],
 myTasks:['04 / INSPECTION QUEUE','按批次和状态筛选任务，进入标注或分配质检员。'],
 review:['05 / REVIEW QUEUE','核对原图与标注，按审核权限通过或退回任务。'],
 reviewHistory:['06 / AUDIT TRAIL','根据最终状态查找任务，回看审核意见与流转记录。']
}
const intro = computed(() => intros[route.name] ?? [])
const hasSectionIntro = computed(() => Boolean(intro.value.length))
async function onLogout() {
 try {await logout()} catch { /* 本地退出仍然可用 */ }
 auth.clear()
 await router.push('/login')
}
</script>
<style>
.vqc-shell{--vqc-ink:#202725;--vqc-muted:#68736c;--vqc-line:#e2e7df;--vqc-accent:#315b48;--el-color-primary:#37664e;display:grid;grid-template-columns:220px minmax(0,1fr);min-height:100%;background:#f3f5f0;color:var(--vqc-ink);font-family:Inter,"Segoe UI","Microsoft YaHei",sans-serif}
.vqc-shell *{box-sizing:border-box}.vqc-shell a{text-decoration:none;color:inherit}.vqc-rail{min-width:0;position:sticky;top:0;height:100dvh;display:flex;flex-direction:column;padding:24px 14px 17px;background:#172923;color:#e2eae1;overflow:auto}.vqc-brand{display:flex;align-items:center;gap:11px;padding:0 9px 24px;font:bold 25px/1 system-ui;letter-spacing:-.07em}.vqc-mark{width:37px;height:37px;display:grid;place-items:center;background:#d5e7af;color:#26382d;border-radius:10px}.vqc-mark svg{width:24px;height:24px}.mark-accent{color:#d5e7af}.vqc-brand small{display:block;color:#a1b6a5;font:700 8px/1.3 ui-monospace,monospace;letter-spacing:.13em;margin-top:5px}.vqc-nav-group{margin:5px 0 19px}.vqc-nav-group p,.vqc-rail-foot{margin:0 0 6px;padding-inline:10px;font:700 10px/1.5 system-ui;letter-spacing:.13em;color:#a1b6a5}.vqc-nav-group a{display:flex;align-items:center;gap:10px;min-height:41px;margin:2px 0;padding:8px 10px;font-size:13px;border-radius:7px;color:#d7e4da;border:1px solid transparent}.vqc-nav-group a:hover{background:#263c31}.vqc-nav-group a.active{color:#ecf7d9;background:#2c4836;border-color:#445c47;font-weight:700}.vqc-nav-group svg{width:17px;height:17px;color:#b6cfba}.vqc-rail-foot{margin-top:auto;padding-top:14px;border-top:1px solid #32463c}.vqc-rail-foot i{display:inline-block;width:6px;height:6px;border-radius:50%;background:#c1d896;margin-right:6px}
.vqc-main{min-width:0}.vqc-top{height:62px;padding:0 clamp(16px,3vw,41px);display:flex;justify-content:space-between;align-items:center;background:#fff;border-bottom:1px solid var(--vqc-line);gap:12px}.vqc-crumb{font-size:12px;color:var(--vqc-muted)}.vqc-crumb span{margin-inline:6px;color:#a2aaa2}.vqc-crumb strong{color:var(--vqc-ink)}.vqc-account{display:flex;align-items:center;gap:8px;font-size:12px}.vqc-account small{display:block;color:var(--vqc-muted);margin-top:2px}.vqc-avatar{width:33px;height:33px;border-radius:50%;display:grid;place-items:center;background:#deeadb;color:#365441;font-weight:800}.vqc-account button{cursor:pointer;border:0;background:none;color:#53685b;font:inherit;padding:6px;margin-left:8px}.vqc-stage{max-width:1500px;margin-inline:auto;padding:clamp(15px,3vw,40px)}.vqc-stage h1{letter-spacing:-.045em}.vqc-pagehead{margin-bottom:22px}.vqc-pagehead h1{font-size:32px;margin:4px 0 6px}.vqc-pagehead p:not(.vqc-kicker){color:var(--vqc-muted);font-size:13px;margin:0}.vqc-kicker{margin:0;color:#426b52;font:700 11px ui-monospace,monospace;letter-spacing:.12em}.vqc-shell .el-card{border-color:var(--vqc-line);border-radius:13px;box-shadow:none}.vqc-shell .el-table{--el-table-header-bg-color:#f2f5ef;--el-table-border-color:#e5eae2}.vqc-shell .el-button{border-radius:7px}
@media(max-width:840px){.vqc-shell{grid-template-columns:1fr}.vqc-rail{position:static;height:auto;padding:12px 14px;display:block}.vqc-brand{padding:0 0 8px;font-size:20px}.vqc-mark{width:30px;height:30px}.vqc-rail nav{display:flex;overflow:auto;gap:12px}.vqc-nav-group{display:flex;gap:4px;margin:0;white-space:nowrap}.vqc-nav-group p,.vqc-rail-foot{display:none}.vqc-nav-group a{min-height:33px;padding:5px 7px;font-size:11px}.vqc-nav-group svg{width:13px;height:13px}.vqc-top{height:48px}}
</style>
