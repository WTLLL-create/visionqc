<template>
  <section class="bench" aria-labelledby="bench-title">
    <header class="bench-heading">
      <div><p class="vqc-kicker">QUALITY LAB / BLIND CHECK</p><h1 id="bench-title">质检正确率</h1><p>逐张判定正常或缺陷，提交后再与 VisA 参考标签比对。</p></div>
      <RouterLink :to="{name:'samples'}">← 样本图册</RouterLink>
    </header>
    <section v-if="!available" class="bench-notice"><strong>此环境未接入参考标签</strong><p>任务审核通过率不能代替正确率。有可用的人工判定或模型结果，以及独立参考标签后，才能计分。</p></section>
    <template v-else>
      <div class="bench-notice" v-if="message" role="alert">{{ message }} <button class="bench-ghost" @click="load">重新加载</button></div>
      <div v-if="samples.length" class="bench-layout">
        <section class="bench-work" aria-label="待判样本">
          <div class="bench-viewhead"><span class="bench-index">{{ current?.code }}</span><span>{{ current?.categoryLabel }}</span><span>{{ index+1 }} / {{ samples.length }}</span></div>
          <div class="bench-image" v-if="current"><img :key="current.id" :src="imageFileUrl(current.id)" :alt="current.code + ' ' + current.categoryLabel"></div>
          <div class="bench-actions">
            <button type="button" class="bench-ghost" @click="go(index-1)" :disabled="index===0">← 上一张</button>
            <div class="bench-votes" v-if="!report" aria-label="判定选项">
              <button type="button" class="vote ok" :aria-pressed="votes[current.id]==='NORMAL'" @click="vote('NORMAL')">正常</button>
              <button type="button" class="vote ng" :aria-pressed="votes[current.id]==='DEFECT'" @click="vote('DEFECT')">缺陷</button>
            </div>
            <span v-else class="bench-outcome" :data-result="result?.correct">{{ result ? (result.correct ? '判对' : '判错') : '未判' }}<template v-if="result"> · 你的判断：{{ outcomeName(result.predicted) }} · 参考：{{ outcomeName(result.expected) }}</template></span>
            <button type="button" class="bench-ghost" @click="go(index+1)" :disabled="index===samples.length-1">下一张 →</button>
          </div>
        </section>
        <aside class="bench-side">
          <div class="bench-progress"><div><p class="vqc-kicker">SESSION</p><h2>本次盲测</h2></div><strong>{{ answered }} / {{ samples.length }}</strong></div>
          <div class="bench-track" role="progressbar" :aria-valuenow="answered" :aria-valuemax="samples.length" aria-label="已判样本数"><i :style="{width:100*answered/samples.length+'%'}"/></div>
          <p class="bench-hint">{{ report ? '点击编号回看判定结果。' : '可跳题、改判；提交前不显示参考标签。' }}</p>
          <div class="bench-number-grid" aria-label="样本导航">
            <button v-for="(item,i) in samples" :key="item.id" type="button" :aria-label="'样本 '+(i+1)" :aria-current="i===index?'step':undefined" :data-state="state(item.id)" @click="go(i)">{{ i+1 }}</button>
          </div>
          <button v-if="!report" type="button" class="bench-submit" :disabled="!answered || pending" @click="score">{{ pending?'正在计分…':'提交 '+answered+' 张并计分' }}</button>
          <button v-else type="button" class="bench-submit" @click="restart">重新开始</button>
          <p class="bench-hint">部分提交只统计已判样本；覆盖率会和正确率一起显示。</p>
        </aside>
      </div>
      <section v-if="report" class="bench-results" aria-label="本次质检结果">
        <div class="bench-result-head"><div><p class="vqc-kicker">BENCHMARK RESULT</p><h2>本次判定结果</h2></div><p>口径：判对数 ÷ 已判样本数。不是模型准确率或生产良率。</p></div>
        <div class="bench-score-grid">
          <div><span>已判正确率</span><strong>{{ pct(report.accuracy) }}</strong><small>{{ report.correct }} / {{ report.answered }} 判对</small></div>
          <div><span>测试覆盖</span><strong>{{ pct(report.answered/report.total) }}</strong><small>{{ report.answered }} / {{ report.total }} 已判</small></div>
          <div><span>漏检率</span><strong>{{ pct(report.missedRate) }}</strong><small>{{ report.fn }} 缺陷误判正常</small></div>
          <div><span>误报率</span><strong>{{ pct(report.falseAlarmRate) }}</strong><small>{{ report.fp }} 正常误判缺陷</small></div>
        </div>
        <table class="bench-matrix"><caption>混淆矩阵 · 正类 = 缺陷</caption><thead><tr><th scope="col">参考标签 / 你的判断</th><th scope="col">缺陷</th><th scope="col">正常</th></tr></thead><tbody><tr><th scope="row">缺陷</th><td>{{ report.tp }} 正确检出</td><td>{{ report.fn }} 漏检</td></tr><tr><th scope="row">正常</th><td>{{ report.fp }} 误报</td><td>{{ report.tn }} 正确排除</td></tr></tbody></table>
      </section>
      <p class="bench-cite">参考数据：<a href="https://registry.opendata.aws/visa/" target="_blank" rel="noreferrer">VisA</a> · 手工抽样练习，不可外推到产线。</p>
    </template>
  </section>
</template>
<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { getBlindSamples, sampleFileUrl, scoreSamples, type BlindSample, type ScoreResult, type Verdict } from '../api/sampleLibrary'
const imageFileUrl=sampleFileUrl
const available=true
const samples=ref<BlindSample[]>([]), votes=ref<Record<number,Verdict>>({}), index=ref(0), pending=ref(false), message=ref(''), report=ref<ScoreResult|null>(null)
const current=computed(()=>samples.value[index.value])
const answered=computed(()=>Object.keys(votes.value).length)
const result=computed(()=>report.value?.details.find(x=>x.id===current.value?.id))
async function load(){
  if(!available)return
  message.value=''
  try{
    const data=await getBlindSamples()
    samples.value=data.items
  }catch{message.value='暂时无法读取盲测样本。'}
}
function go(i:number){if(i>=0&&i<samples.value.length)index.value=i}
function vote(value:Verdict){if(report.value||pending.value||!current.value)return;votes.value={...votes.value,[current.value.id]:value};go(index.value+1)}
function pct(x:number|null){return typeof x==='number'&&Number.isFinite(x)?(x*100).toFixed(1)+'%':'—'}
function outcomeName(x:Verdict){return x==='DEFECT'?'缺陷':'正常'}
function state(id:number){
 if(!report.value)return votes.value[id]?'done':'todo'
 const row=report.value.details.find(x=>x.id===id);return row?(row.correct?'good':'wrong'):'todo'
}
function restart(){report.value=null;votes.value={};index.value=0;message.value=''}
async function score(){
 if(!answered.value||pending.value||report.value)return
 pending.value=true;message.value=''
 try{
  report.value=await scoreSamples(Object.entries(votes.value).map(([id,predicted])=>({id:Number(id),predicted})))
  const i=samples.value.findIndex(x=>report.value?.details.some(y=>x.id===y.id&&!y.correct))
  if(i>=0)go(i)
 }catch{message.value='计分失败，已保留本次判定，可再次提交。'}
 finally{pending.value=false}
}
onMounted(load)
</script>
<style scoped>
.bench{color:#203029}.bench-heading{display:flex;align-items:end;justify-content:space-between;gap:14px;margin-bottom:17px}.bench-heading h1{font-size:clamp(30px,4vw,46px);margin:5px 0 8px}.bench-heading p:not(.vqc-kicker),.bench-cite{color:#6a786e;font-size:13px;margin:0}.bench-heading a{font-size:12px;color:#375f49!important}.bench-notice{border:1px solid #e6e3ce;background:#faf5e8;padding:12px;border-radius:9px;margin-bottom:12px}.bench-layout{display:grid;grid-template-columns:minmax(0,1fr) minmax(255px,330px);gap:13px;align-items:start}
.bench-work,.bench-side,.bench-results{border:1px solid #dae5db;background:#fff;border-radius:13px;overflow:hidden}.bench-viewhead{display:flex;gap:10px;align-items:center;padding:9px 13px;color:#5f7065;font:12px system-ui}.bench-viewhead>span:last-child{margin-left:auto;font:12px ui-monospace,monospace}.bench-index{background:#eaf1e8;color:#315b48;padding:5px;border-radius:5px;font:700 12px monospace}.bench-image{height:clamp(265px,46vh,600px);display:grid;place-items:center;background:#243a33}.bench-image img{max-height:100%;max-width:100%;height:100%;object-fit:contain}.bench-actions{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:6px;padding:10px}
.bench button{font:inherit;cursor:pointer}.bench button:disabled{cursor:not-allowed;opacity:.55}.bench-ghost,.vote{border:1px solid #dce7dd;background:#f7faf7;color:#315b48;border-radius:6px;padding:7px 9px;font-size:12px!important}.bench-votes{display:flex;gap:7px}.vote{min-width:78px;font-weight:700!important}.vote.ok{background:#edf7ed;color:#315f44}.vote.ng{background:#fcf1e4;color:#8e592e;border-color:#e9d7bc}.vote[aria-pressed=true]{outline:2px solid currentColor;outline-offset:1px}.bench-outcome{font-size:12px;color:#5c6c61}.bench-outcome[data-result=false]{color:#984f32}
.bench-side{padding:14px}.bench-progress{display:flex;justify-content:space-between;align-items:center}.bench-progress h2,.bench-result-head h2{margin:4px 0;font-size:21px}.bench-progress strong{font:700 21px monospace;color:#315b48}.bench-track{height:6px;background:#eaf0ea;border-radius:8px;margin:8px 0}.bench-track i{display:block;height:6px;border-radius:8px;background:#64916d}.bench-hint{color:#647369;font-size:11px;margin:8px 0}.bench-number-grid{display:grid;grid-template-columns:repeat(10,minmax(0,1fr));gap:3px}.bench-number-grid button{padding:4px 0;border:1px solid #e9eee9;border-radius:4px;background:#f5f7f3;color:#42564a;font:11px ui-monospace,monospace}.bench-number-grid button[aria-current=step]{box-shadow:inset 0 0 0 1px #486f52}.bench-number-grid button[data-state=done],.bench-number-grid button[data-state=good]{background:#dceedd;color:#335943}.bench-number-grid button[data-state=wrong]{background:#f9eadc;color:#92552f}.bench-submit{width:100%;border:0;border-radius:7px;background:#315b48;color:#fff;padding:9px;margin-top:12px;font-weight:700!important}.bench-results{padding:15px;margin-top:14px}.bench-result-head{display:flex;flex-wrap:wrap;gap:8px;justify-content:space-between;align-items:end}.bench-result-head>p,.bench-score-grid span,.bench-score-grid small{font-size:11px;color:#647369}.bench-score-grid{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:7px;margin:10px 0}.bench-score-grid>div{border:1px solid #e4ebe3;border-radius:8px;padding:9px}.bench-score-grid strong{display:block;font-size:24px;color:#315b48}.bench-matrix{border-collapse:collapse;font-size:12px;width:100%}.bench-matrix caption{text-align:left;color:#617263;margin:5px 0}.bench-matrix th,.bench-matrix td{border:1px solid #e2e9e1;padding:7px;text-align:left}.bench-matrix thead{background:#eef4ed}.bench-cite{margin-top:12px!important;font-size:11px!important}.bench-cite a{text-decoration:underline;color:#315b48}
@media(max-width:950px){.bench-layout{grid-template-columns:1fr}.bench-number-grid{grid-template-columns:repeat(10,minmax(0,32px))}}@media(max-width:560px){.bench-score-grid{grid-template-columns:1fr 1fr}}
</style>
