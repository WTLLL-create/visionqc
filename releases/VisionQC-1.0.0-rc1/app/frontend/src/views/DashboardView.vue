<template>
  <section class="vqc-overview" :aria-label="statistics ? '质量统计' : '运营总览'">
    <div class="vqc-hero" :class="{compact:statistics}">
      <div class="vqc-hero-copy">
        <p><i/> {{ statistics ? 'OPERATIONS / DATA' : 'VISIONQC / OPERATIONS' }}</p>
        <h1>{{ statistics ? '质量作业统计' : '工业视觉质检' }}</h1>
        <div>{{ statistics ? '按任务状态汇总当前角色可见的质检记录。' : '从零件影像到审核结论，每一道质量记录都能追溯。' }}</div>
        <div v-if="statistics && benchmarkEnabled" class="vqc-hero-actions"><RouterLink class="solid" to="/benchmark">开始正确率盲测 <span>↗</span></RouterLink><span class="metric-note">真值对照 · 漏检 · 误报</span></div>
        <div v-if="!statistics" class="vqc-hero-actions"><RouterLink class="solid" :to="primary.to">{{ primary.label }} <span>↗</span></RouterLink><RouterLink to="/batches">查看生产批次 <span>→</span></RouterLink></div>
      </div>
      <svg class="vqc-hero-art" viewBox="0 0 400 245" fill="none" aria-hidden="true">
        <defs><pattern id="vqc-grid" width="22" height="22" patternUnits="userSpaceOnUse"><path d="M22 0H0v22" stroke="#d8e9cd" stroke-opacity=".14"/></pattern></defs>
        <rect width="400" height="245" fill="url(#vqc-grid)"/><g stroke="#b7d3aa" stroke-width="1.3"><circle cx="232" cy="123" r="85" opacity=".55"/><circle cx="232" cy="123" r="68"/><circle cx="232" cy="123" r="44"/><circle cx="232" cy="123" r="29" stroke-dasharray="4 5"/><path d="m232 38 74 43v84l-74 43-74-43V81zM232 17v211M124 123h217"/><path d="M59 75V53h24m247 0h22v22M59 172v22h24m247 0h22v-22" opacity=".8"/><rect x="258" y="75" width="63" height="41" stroke="#e4cb87"/><path d="m321 95 28-25" stroke="#e4cb87"/></g><g fill="#b7d3aa"><circle cx="232" cy="56" r="5"/><circle cx="165" cy="123" r="5"/><circle cx="232" cy="190" r="5"/><circle cx="299" cy="123" r="5"/></g><g fill="#c6d9c1" font-family="monospace" font-size="9" letter-spacing="2"><text x="60" y="215">VQC / OPTICAL SCAN</text><text x="313" y="221">FRAME 01</text></g></svg>
    </div>
    <div v-if="statistics" class="vqc-scope"><label for="vqc-batch-filter">统计范围</label><select id="vqc-batch-filter" v-model="batchScope" @change="load"><option value="">全部批次</option><option v-for="b in filterBatches" :key="b.id" :value="b.id">{{ b.batchCode }} · {{ b.productType }}</option></select><span>数量与占比随批次切换</span></div>
    <div class="vqc-metrics" v-loading="loading">
      <article v-for="m in metrics" :key="m.key" class="vqc-metric">
        <div><span>{{ m.title }}</span><b :class="m.color">{{ m.glyph }}</b></div>
        <strong>{{ counts[m.key] ?? '—' }}</strong><small>{{ m.caption }}</small>
      </article>
    </div>
    <el-alert v-if="error" :title="error" type="warning" :closable="false" show-icon />
    <div class="vqc-dashboard-grid">
      <WorkflowChart :counts="counts" :loading="loading" :destination="chartDestination" :batch-id="batchScope" @refresh="load" />
      <section class="vqc-box">
        <div class="vqc-box-heading"><div><p class="vqc-kicker">PRODUCTION LOTS</p><h2>近期生产批次</h2></div><RouterLink class="vqc-quiet" to="/batches">全部批次 →</RouterLink></div>
        <div v-if="batches.length" class="vqc-recent">
          <RouterLink v-for="b in batches" :key="b.id" :to="{name:'batchDetail',params:{batchId:b.id}}">
            <span class="vqc-lot-icon">▧</span><span><strong>{{ b.batchCode }}</strong><small>{{ b.productType || '—' }} · {{ b.captureDate || '—' }}</small></span><i :class="{closed:b.status!=='OPEN'}">{{ b.status==='OPEN'?'开放':'已关闭' }}</i>
          </RouterLink>
        </div><el-empty v-else :image-size="52" description="暂无可见批次" />
      </section>
    </div>
    <SamplePanel />
  </section>
</template>
<script setup>
import { computed, onMounted, ref } from 'vue'
import { useAuthStore } from '../stores/auth'
import { listTasks } from '../api/task'
import { listBatches } from '../api/batch'
import SamplePanel from '../components/SamplePanel.vue'
import WorkflowChart from '../components/WorkflowChart.vue'
defineProps({statistics:Boolean})
const auth=useAuthStore(), counts=ref({}), batches=ref([]), filterBatches=ref([]), batchScope=ref(''), loading=ref(false), error=ref('')
const benchmarkEnabled=true
const chartDestination=computed(()=>auth.has('REVIEWER') ? '/review' : '/my-tasks')
const states=[['NEW','待分配'],['ASSIGNED','待标注'],['IN_PROGRESS','标注中'],['SUBMITTED','待审核'],['REJECTED','已驳回'],['APPROVED','已通过']]
const metrics=[{key:'all',title:'可见任务',caption:'覆盖当前角色可访问的任务',glyph:'▤',color:'stone'},{key:'IN_PROGRESS',title:'标注中',caption:'正在检查与标注',glyph:'✧',color:'olive'},{key:'SUBMITTED',title:'待审核',caption:'等待审核员复核',glyph:'◴',color:'amber'},{key:'APPROVED',title:'审核通过',caption:'已完成审核的任务',glyph:'✓',color:'green'}]
const primary=computed(()=>auth.has('ADMIN')?{label:'进入任务分配',to:'/my-tasks'}:auth.has('REVIEWER')?{label:'进入审核工作台',to:'/review'}:{label:'进入我的质检任务',to:'/my-tasks'})
async function load(){
  if(loading.value)return
  loading.value=true;error.value=''
  const resolved=await Promise.allSettled([listBatches({page:0,size:100}),...['all',...states.map(([s])=>s)].map(status=>listTasks({page:0,size:1,...(batchScope.value?{batchId:batchScope.value}:{}),...(status==='all'?{}:{status})}))])
  try{
    filterBatches.value=resolved[0].value?.content ?? []
    batches.value=filterBatches.value.slice(0,4)
    counts.value=Object.fromEntries(['all',...states.map(([s])=>s)].map((s,i)=>[s,resolved[i+1].value?.totalElements]))
    if(resolved.some(x=>x.status==='rejected'))error.value='部分数据暂时读不到。未取得的指标显示为「—」，不会按零处理。'
  }finally{loading.value=false}
}
onMounted(load)
</script>
<style scoped>
.vqc-hero{min-height:235px;position:relative;overflow:hidden;background:linear-gradient(110deg,#213d32,#345748);color:#f0f6eb;border-radius:17px;padding:34px clamp(20px,3.8vw,50px);isolation:isolate}
.vqc-hero-copy{position:relative;z-index:1}.vqc-hero-copy>p{font:700 11px ui-monospace,monospace;letter-spacing:.16em;color:#cfdec1;margin:0 0 13px}.vqc-hero-copy i{display:inline-block;width:7px;height:7px;margin-right:5px;background:#d8e7af;border-radius:50%}.vqc-hero h1{margin:0 0 11px;font-size:clamp(30px,4.6vw,57px);line-height:1.06}.vqc-hero-copy>div{font-size:14px;color:#dce8d8}.vqc-hero-art{position:absolute;width:min(48%,480px);height:100%;right:0;top:0;z-index:0;opacity:.82}.vqc-hero-actions{margin-top:24px;display:flex;gap:12px;flex-wrap:wrap}.vqc-hero-actions a{padding:9px 12px;border:1px solid #8aab98;border-radius:7px;font-size:12px;color:#fff}.vqc-hero-actions a.solid{border-color:#dbe9bb;background:#dbe9bb;color:#24382c;font-weight:700}.vqc-hero-actions span{margin-left:6px}
.vqc-metrics{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:12px;margin:15px 0}.vqc-metric,.vqc-box{background:#fff;border:1px solid #e0e6dd;border-radius:13px;padding:17px}.vqc-metric>div{display:flex;align-items:center;justify-content:space-between;font-size:13px;color:#46584d}.vqc-metric>div b{padding:5px 8px;border-radius:7px;background:#edf0ee;color:#496656}.vqc-metric>div .olive{background:#eef1de;color:#526138}.vqc-metric>div .amber{background:#f8edda;color:#90611e}.vqc-metric>div .green{background:#dfede2;color:#33634b}.vqc-metric>strong{display:block;font-size:36px;line-height:1.1;letter-spacing:-.07em;margin:8px 0 5px}.vqc-metric small,.vqc-caption,.vqc-recent small{color:#667369;font-size:11px}.vqc-dashboard-grid{display:grid;grid-template-columns:minmax(0,1.25fr) minmax(0,1fr);gap:13px;margin-top:15px}
.vqc-box-heading{display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:14px}.vqc-box h2{font-size:20px;margin:5px 0 0}.vqc-quiet{border:0;background:#eef3ed;color:#365f4a!important;border-radius:6px;padding:6px 8px;cursor:pointer;white-space:nowrap;font:12px system-ui}.vqc-stages{display:grid;gap:9px}.vqc-stage-line{display:grid;grid-template-columns:60px minmax(0,1fr) 31px;align-items:center;gap:8px;font-size:12px}.vqc-track{background:#eff2ee;border-radius:4px;height:7px}.vqc-track i{display:block;height:7px;background:#819d88;border-radius:4px}.vqc-track .submitted{background:#d2a553}.vqc-track .rejected{background:#bc765f}.vqc-track .approved{background:#528766}.vqc-stage-line strong{text-align:right;font-variant-numeric:tabular-nums}.vqc-caption{margin-bottom:0}.vqc-recent{display:grid;gap:6px}.vqc-recent a{border-bottom:1px solid #eef1ec;display:grid;grid-template-columns:35px 1fr auto;align-items:center;gap:8px;padding:7px 0}.vqc-recent a:hover strong{color:#37664e}.vqc-lot-icon{background:#edf3e9;padding:7px;border-radius:6px;text-align:center;color:#4f6e57}.vqc-recent strong,.vqc-recent small{display:block}.vqc-recent strong{font-size:13px;margin-bottom:2px}.vqc-recent i{font-style:normal;font-size:11px;padding:3px 6px;border-radius:5px;color:#33704a;background:#e7f3e9}.vqc-recent i.closed{color:#69746d;background:#eef0ed}
@media(max-width:940px){.vqc-hero-art{opacity:.36}.vqc-dashboard-grid{grid-template-columns:1fr}}@media(max-width:600px){.vqc-metrics{grid-template-columns:1fr 1fr}.vqc-hero{padding-block:23px;min-height:auto}}
.vqc-hero.compact{min-height:160px;padding-block:22px}.vqc-hero.compact h1{font-size:clamp(28px,4vw,43px)}.vqc-hero-actions .metric-note{font-size:11px;align-self:center;margin:0}.vqc-scope{margin:13px 0 0;display:flex;align-items:center;flex-wrap:wrap;gap:8px;color:#607366;font-size:12px}.vqc-scope label{font-weight:700;color:#324d3c}.vqc-scope select{border:1px solid #dce7dc;background:#fff;padding:5px 8px;border-radius:6px;color:#315b48;font:inherit;max-width:100%}
</style>
