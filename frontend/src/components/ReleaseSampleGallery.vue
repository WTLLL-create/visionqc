<template>
  <section>
    <header class="intro"><div><p class="vqc-kicker">VISIONQC / RELEASE SAMPLES</p><h1>公开样本库</h1><p>可分发的工业质检样本。样本参考标签不代表用户实际审核结果。</p></div><RouterLink class="entry" :to="{ name: 'samples', query: { ...route.query, tab: 'blind' } }">开始盲测 ↗</RouterLink></header>
    <el-alert v-if="error" :title="error" type="warning" :closable="false" />
    <template v-if="data">
      <div class="sample-filters"><label>品类 <select v-model="category"><option value="">全部品类</option><option v-for="g in data.groups" :key="g.category" :value="g.category">{{ g.title }}</option></select></label>
      <label>参考结果 <select v-model="polarity"><option value="">全部样本</option><option value="normal">正常对照</option><option value="defect">缺陷样本</option></select></label>
      <strong>{{ shown.length }} / {{ data.total }} 张</strong></div>
      <div class="grid">
       <button v-for="r in pageRows" :key="r.id" type="button" class="sample-tile" @click="selected=r" :aria-label="'查看样本 '+r.id">
        <span class="specimen"><img :src="file(r.id)" :alt="r.categoryLabel+'实拍样本'" loading="lazy"></span>
        <span class="tile-caption"><span><strong>{{ r.categoryLabel }}</strong><small>VQC-{{ String(r.id).padStart(3,'0') }}</small></span><span class="tag" :class="{normal:r.normal}">{{ r.normal?'正常对照':'缺陷样本' }}</span></span>
       </button>
      </div>
      <el-empty v-if="!shown.length" description="无匹配样本" :image-size="55" />
      <el-pagination class="pages" v-if="shown.length>size" v-model:current-page="page" :page-size="size" :total="shown.length" layout="prev,pager,next" />
      <p class="credit">来源：<a :href="data.source" target="_blank" rel="noreferrer">Amazon Science · Visual Anomaly (VisA)</a>。<a :href="data.licenseUrl" target="_blank" rel="noreferrer">{{ data.license }}</a>。图像已缩放、重编码并去除原始元数据。样本分布不代表生产不良率。</p>
    </template>
    <el-dialog :model-value="Boolean(selected)" title="样本大图" width="min(90vw, 720px)" @close="selected=null"><div v-if="selected" class="large"><img :src="file(selected.id)" :alt="selected.categoryLabel"><p>{{ selected.categoryLabel }} · {{ selected.normal?'正常对照':'缺陷样本' }}</p></div></el-dialog>
  </section>
</template>
<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import { getSampleGallery, sampleFileUrl, type SampleGallery, type SampleItem } from '../api/sampleLibrary'
const route=useRoute(), data=ref<SampleGallery|null>(null), category=ref(String(route.query.category||'')), polarity=ref(''), error=ref(''), selected=ref<SampleItem|null>(null),page=ref(1),size=20
const file=sampleFileUrl
const shown=computed(()=>(data.value?.items??[]).filter(x=>(!category.value||x.category===category.value)&&(!polarity.value||(polarity.value==='normal')===x.normal)))
const pageRows=computed(()=>shown.value.slice((page.value-1)*size,page.value*size))
watch([category,polarity],()=>{page.value=1})
onMounted(async()=>{try{data.value=await getSampleGallery()}catch{error.value='样本库暂时不可用。'}})
</script>
<style scoped>
.intro{display:flex;align-items:end;justify-content:space-between;flex-wrap:wrap;gap:12px;margin-bottom:15px}.intro h1{font-size:38px;margin:5px 0}.intro p:not(.vqc-kicker){margin:0;color:#637668;font-size:13px}.entry{background:#315b48;color:white!important;padding:8px 12px;border-radius:7px;font-size:13px}.sample-filters{display:flex;align-items:center;gap:12px;flex-wrap:wrap;background:#fff;border:1px solid #dfe8df;border-radius:9px;padding:9px 12px;margin-bottom:12px;font-size:12px}.sample-filters strong{margin-left:auto;color:#315b48}.sample-filters select{padding:5px;color:#315b48;background:white;border:1px solid #dbe6dc;border-radius:5px}.grid{display:grid;grid-template-columns:repeat(5,minmax(0,1fr));gap:10px}.sample-tile{border:1px solid #dfe8df;background:#fff;border-radius:9px;overflow:hidden;padding:0;cursor:pointer;text-align:left}.sample-tile:hover{border-color:#749b80}.specimen{display:grid;place-items:center;background:#27352f;aspect-ratio:1.4}.specimen img{width:100%;height:100%;object-fit:contain}.tile-caption{display:flex;justify-content:space-between;gap:5px;align-items:center;padding:8px}.tile-caption strong,.tile-caption small{display:block;color:#2b4937}.tile-caption small{font:10px monospace;margin-top:3px}.tag{color:#845c3a;background:#f5e9d7;border-radius:4px;padding:5px;font-size:10px;white-space:nowrap}.tag.normal{color:#37664e;background:#e5f0e4}.credit{color:#667168;font-size:11px}.credit a{text-decoration:underline!important}.large{text-align:center}.large img{max-width:100%;max-height:70vh}.pages{margin:13px 0}@media(max-width:1100px){.grid{grid-template-columns:repeat(4,minmax(0,1fr))}}@media(max-width:700px){.grid{grid-template-columns:repeat(2,minmax(0,1fr))}}
</style>
