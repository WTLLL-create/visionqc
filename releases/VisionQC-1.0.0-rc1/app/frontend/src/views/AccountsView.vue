<template>
  <div>
    <div class="vqc-pagehead"><p class="vqc-kicker">ADMIN / OPERATORS</p><h1>人员管理</h1><p>创建质检员或审核员。系统不开放匿名自助注册，也不提供通用演示账号。</p></div>
    <el-card><template #header><el-button type="primary" @click="open=true">新建人员</el-button></template>
    <el-table :data="rows" v-loading="loading"><el-table-column prop="username" label="账号" /><el-table-column prop="displayName" label="姓名或显示名称" /><el-table-column label="角色"><template #default="{row}">{{ row.roles.map(r=>labels[r]||r).join('、') }}</template></el-table-column></el-table>
    </el-card>
    <el-dialog v-model="open" title="新建人员" width="min(92vw, 480px)" @closed="form.password=''">
      <el-form label-position="top" @submit.prevent="create">
        <el-form-item label="账号"><el-input v-model="form.username" autocomplete="off" maxlength="40" /></el-form-item>
        <el-form-item label="显示名称"><el-input v-model="form.displayName" maxlength="50" /></el-form-item>
        <el-form-item label="角色"><el-select v-model="form.role"><el-option label="质检员" value="INSPECTOR" /><el-option label="审核员" value="REVIEWER" /></el-select></el-form-item>
        <el-form-item label="独立密码（至少 16 字符，含字母及数字）"><el-input v-model="form.password" type="password" autocomplete="new-password" show-password /></el-form-item>
        <el-button type="primary" native-type="submit" :loading="saving" :disabled="!form.username||!form.displayName||form.password.length<16">创建</el-button>
      </el-form>
    </el-dialog>
  </div>
</template>
<script setup>
import { onMounted, reactive, ref } from 'vue'
import { ElMessage } from 'element-plus'
import request, { ensureCsrf } from '../api/request'
const labels={ADMIN:'管理员',INSPECTOR:'质检员',REVIEWER:'审核员'}
const open=ref(false),loading=ref(false),saving=ref(false),rows=ref([])
const form=reactive({username:'',displayName:'',role:'INSPECTOR',password:''})
async function load(){loading.value=true;try{const data=await request.get('/users',{params:{page:0,size:100}});rows.value=data.content??[]}catch{}finally{loading.value=false}}
async function create(){saving.value=true;try{await ensureCsrf();await request.post('/users',{...form,username:form.username.trim(),displayName:form.displayName.trim()});form.username='';form.displayName='';form.password='';open.value=false;ElMessage.success('账号已创建');await load()}catch{}finally{saving.value=false}}
onMounted(load)
</script>
