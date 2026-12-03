<template>
  <section v-if="data" class="real-set" aria-labelledby="set-title">
    <div class="real-set-head">
      <div><p class="vqc-kicker">BENCHMARK / SAMPLE SET</p><h2 id="set-title">工业样本库</h2><p>公开测试集 · 参考标签与质检任务状态独立</p></div>
      <a :href="data.source" target="_blank" rel="noreferrer">VisA ↗</a>
    </div>
    <div class="real-numbers">
      <div><span>总样本</span><strong>{{ data.total }}</strong></div>
      <div><span>正常对照</span><strong class="normal-text">{{ data.normal }}</strong></div>
      <div><span>缺陷样本</span><strong class="anomaly-text">{{ data.total - data.normal }}</strong></div>
      <div><span>零件类别</span><strong>{{ data.groups.length }}</strong></div>
    </div>
    <div class="real-cards">
      <RouterLink v-for="g in data.groups" :key="g.category" :to="{name:'releaseSamples',query:{category:g.category}}" class="real-card">
        <div class="real-thumb">
          <img v-if="g.heroId" :src="sampleFile(g.heroId)" :alt="g.title + '工业检测实拍样本'" loading="lazy">
          <span class="real-reference">缺陷参考</span>
        </div>
        <div class="real-card-body">
          <div><strong>{{ g.title }}</strong><span>{{ g.normal + g.anomaly }} 张</span></div>
          <div class="sample-bar" :aria-label="g.title + '：正常 ' + g.normal + '，缺陷 ' + g.anomaly"><i :style="{flex:g.normal}"/><b :style="{flex:g.anomaly}"/></div>
          <small>正常 {{ g.normal }} · 缺陷 {{ g.anomaly }} <b aria-hidden="true">↗</b></small>
        </div>
      </RouterLink>
    </div>
    <p class="set-note"><span><i/>正常对照</span><span><i/>缺陷样本</span><span>人为配比，不代表生产不良率。</span><a :href="data.licenseUrl" target="_blank" rel="noreferrer">{{ data.license }} ↗</a></p>
  </section>
</template>
<script setup>
import { onMounted, ref } from 'vue'
import request from '../api/request'
const sampleFile=id=>'/api/v1/sample-library/'+id+'/file'
const data=ref(null)
onMounted(async()=>{
 try {data.value=await request.get('/sample-library')} catch { /* request layer informs the user */ }
})
</script>
<style scoped>
.real-set{margin-top:18px;background:#fff;border:1px solid #dfe6dc;border-radius:14px;padding:19px;color:#1c2b24}
.real-set-head{display:flex;justify-content:space-between;align-items:center;gap:12px}.real-set-head h2{font-size:25px;letter-spacing:-.04em;margin:5px 0}.real-set-head p:not(.vqc-kicker){font-size:12px;color:#68766d;margin:0}.real-set-head>a{font-size:12px;padding:8px 10px;border:1px solid #d6e2d7;border-radius:8px;color:#315b48!important}
.real-numbers{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));margin:16px 0;gap:10px}
.real-numbers>div{border:1px solid #edf0ea;border-radius:8px;padding:9px 11px;background:#f7f8f4}.real-numbers span{font-size:11px;color:#647066}.real-numbers strong{display:block;font-size:25px;font-weight:770;line-height:1.2}.normal-text{color:#386650}.anomaly-text{color:#995e31}
.real-cards{display:grid;grid-template-columns:repeat(5,minmax(0,1fr));gap:10px}
.real-card{min-width:0;border:1px solid #e6ebe4;border-radius:9px;overflow:hidden;display:block;transition:transform .15s ease,border-color .15s ease}.real-card:hover{transform:translateY(-2px);border-color:#8fae95}.real-thumb{background:#202c2b;aspect-ratio:1.4;position:relative}.real-thumb img{position:absolute;inset:0;width:100%;height:100%;object-fit:contain}.real-reference{position:absolute;right:6px;bottom:6px;background:#26352cdb;color:#fff0c6;font-size:10px;border-radius:4px;padding:3px 5px;white-space:nowrap}.real-card-body{padding:9px}.real-card-body>div:first-child{display:flex;justify-content:space-between;gap:6px;align-items:center}.real-card-body>div span,.real-card-body small{color:#6a786f;font-size:11px}.sample-bar{display:flex;height:5px;overflow:hidden;border-radius:3px;margin:7px 0 4px}.sample-bar i,.set-note span:nth-child(1) i{background:#6b9c79}.sample-bar b,.set-note span:nth-child(2) i{background:#d2a36f}.real-card-body small b{float:right;color:#315b48}.set-note{font-size:11px;color:#657568;margin:11px 0 0;display:flex;flex-wrap:wrap;gap:9px}.set-note i{display:inline-block;width:7px;height:7px;border-radius:2px;margin-right:3px}.set-note a{color:#315b48;text-decoration:underline}
@media(max-width:1000px){.real-cards{grid-template-columns:repeat(3,minmax(0,1fr))}}@media(max-width:620px){.real-cards,.real-numbers{grid-template-columns:repeat(2,minmax(0,1fr))}.real-set{padding:12px}.real-set-head>a{white-space:nowrap;padding:6px}}
</style>
