<template>
  <section class="vqc-box flow-chart" aria-labelledby="vqc-flow-title">
    <div class="vqc-box-heading"><div><p class="vqc-kicker">WORKFLOW / TASK COUNTS</p><h2 id="vqc-flow-title">任务状态分布</h2></div><button type="button" class="vqc-quiet" :disabled="loading" @click="$emit('refresh')">刷新</button></div>
    <div class="flow-chart-body">
      <div class="flow-visual">
        <div class="flow-ring" :class="{'has-data':complete && total>0}" :style="{'--ring': segments}" role="img" :aria-label="complete ? total + ' 个任务，各状态分布见右侧' : '统计尚未完整'">
          <div><strong>{{ Number.isFinite(total) ? total : '—' }}</strong><span>可见任务</span></div>
        </div>
        <small v-if="!complete">状态统计缺失或刷新中</small><small v-else-if="total===0">暂无任务</small><small v-else>按当前角色可见任务统计</small>
      </div>
      <div class="flow-legend">
        <div class="flow-column-names" aria-hidden="true"><span>状态</span><span>数量</span><span>占比</span></div>
        <component :is="Number.isFinite(counts[stage.key]) ? 'RouterLink' : 'div'" v-for="stage in stages" :key="stage.key" :to="{path:destination,query:{status:stage.key,...(batchId?{batch:batchId}:{})}}" class="flow-line">
          <span><i :style="{background:stage.color}"/>{{ stage.name }}</span><strong>{{ counts[stage.key] ?? '—' }}</strong><span>{{ share(stage.key) }} <b v-if="Number.isFinite(counts[stage.key])" aria-hidden="true">›</b></span>
        </component>
      </div>
    </div>
    <p class="flow-note">点击状态可查看任务明细；「审核通过」不是产品良率，也不是检验正确率。</p>
  </section>
</template>
<script setup>
import { computed } from 'vue'
const props=defineProps({counts:{type:Object,required:true},loading:Boolean,batchId:[Number,String],destination:{type:String,required:true}})
defineEmits(['refresh'])
const stages=[{key:'NEW',name:'待分配',color:'#a6aba7'},{key:'ASSIGNED',name:'待标注',color:'#7e9a91'},{key:'IN_PROGRESS',name:'标注中',color:'#4c897d'},{key:'SUBMITTED',name:'待审核',color:'#d7a452'},{key:'REJECTED',name:'已驳回',color:'#be795d'},{key:'APPROVED',name:'已通过',color:'#526b45'}]
const total=computed(()=>props.counts.all)
const complete=computed(()=>Number.isFinite(total.value)&&stages.every(s=>Number.isFinite(props.counts[s.key]))&&stages.reduce((a,s)=>a+props.counts[s.key],0)===total.value)
const segments=computed(()=>{
 if(!complete.value||total.value<=0)return '#e7eee7'
 let start=0
 const stops=stages.flatMap(s=>{const portion=(props.counts[s.key]/total.value)*100;const previous=start;start+=portion;return portion>0?[s.color+' '+previous.toFixed(2)+'% '+start.toFixed(2)+'%']:[]})
 return 'conic-gradient('+stops.join(', ')+')'
})
function share(key){return complete.value&&total.value>0?(100*props.counts[key]/total.value).toFixed(1)+'%':'—'}
</script>
<style scoped>
.vqc-box{background:#fff;border:1px solid #e0e6dd;border-radius:13px;padding:17px}.vqc-box-heading{display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:14px}.vqc-box-heading h2{font-size:20px;margin:5px 0 0}.vqc-quiet{border:0;background:#eef3ed;color:#365f4a;border-radius:6px;padding:6px 8px;font:12px system-ui;cursor:pointer}.vqc-quiet:disabled{opacity:.5;cursor:wait}.flow-chart-body{display:grid;grid-template-columns:155px minmax(0,1fr);align-items:center;gap:14px}.flow-visual{display:grid;justify-items:center;gap:8px}.flow-ring{position:relative;width:132px;aspect-ratio:1;display:grid;place-items:center;border-radius:50%;background:var(--ring);flex-shrink:0}.flow-ring>div{background:#fff;aspect-ratio:1;width:75%;display:grid;align-content:center;justify-items:center;border-radius:50%}.flow-ring strong{font-size:35px;font-variant-numeric:tabular-nums;line-height:1.05;letter-spacing:-.07em}.flow-ring span,.flow-visual small{font-size:10px;color:#617468}.flow-legend{min-width:0}.flow-column-names,.flow-line{display:grid;grid-template-columns:minmax(0,1fr) 36px 61px;align-items:center;gap:5px}.flow-column-names{text-align:right;color:#6b796f;font-size:11px;margin-bottom:3px}.flow-column-names span:first-child{text-align:left}.flow-column-names span:last-child{padding-right:13px}.flow-line{border-bottom:1px solid #f0f2ee;padding:6px 0;color:#334c3e;font-size:12px;text-decoration:none;font-variant-numeric:tabular-nums}.flow-line:hover{background:#f2f6ef}.flow-line>span:first-child{white-space:nowrap}.flow-line strong,.flow-line>span:last-child{text-align:right}.flow-line i{width:8px;height:8px;border-radius:2px;display:inline-block;margin-right:5px}.flow-line b{color:#739080;margin-left:3px}.flow-note{font-size:11px;color:#667669;margin:11px 0 0}@media(max-width:550px){.flow-chart-body{grid-template-columns:110px minmax(0,1fr);gap:8px}.flow-ring{width:93px}.flow-ring strong{font-size:27px}.flow-visual small{text-align:center}.flow-column-names,.flow-line{grid-template-columns:minmax(0,1fr) 27px 58px}}
</style>
