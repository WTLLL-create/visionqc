<template>
  <section class="sample-workspace">
    <nav class="sample-tabs" aria-label="样本工作台">
      <RouterLink :to="{ name: 'samples', query: { ...route.query, tab: undefined } }" :aria-current="!blind ? 'page' : undefined">样本图册</RouterLink>
      <RouterLink :to="{ name: 'samples', query: { ...route.query, tab: 'blind' } }" :aria-current="blind ? 'page' : undefined">正确率盲测</RouterLink>
    </nav>
    <SampleBenchmark v-if="blind" />
    <ReleaseSampleGallery v-else />
  </section>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { useRoute } from 'vue-router'
import ReleaseSampleGallery from '../components/ReleaseSampleGallery.vue'
import SampleBenchmark from '../components/SampleBenchmark.vue'

const route = useRoute()
const blind = computed(() => route.query.tab === 'blind')
</script>

<style scoped>
.sample-tabs{display:flex;gap:8px;margin-bottom:16px}
.sample-tabs a{color:#315b48;border:1px solid #dce7de;background:white;border-radius:7px;padding:8px 14px;font-size:13px;text-decoration:none}
.sample-tabs a[aria-current=page]{color:white;background:#315b48;border-color:#315b48}
.sample-workspace :deep(.vqc-kicker){color:#607868;font-size:11px;letter-spacing:.12em;font-weight:700}
</style>
