# VisionQC — 工业视觉质检与缺陷复核平台

面向工业零件图片的质检业务系统：图片批次管理 → 人工缺陷标注 → 审核工作流 → 质量统计与追踪。
项目目的是展示完整全栈能力（Java + Spring Boot + MySQL + Vue 3），不做 AI 模型、不做相机控制。

## 目录结构

```
visionqc/
├── docs/                # 设计文档（01 需求架构 / 02 数据库 / 03 状态机 / 04 API / 05 前端结构 / 06 设计取舍与实现说明）
├── scripts/             # e2e-upload-regression.ps1、e2e-review-workflow.ps1 端到端脚本
├── backend/             # Spring Boot 3 + Java 17 + JPA + Flyway + Spring Security
├── frontend/            # Vue 3 + Vite + TypeScript（strict，vue-tsc 守构建）+ Pinia + Element Plus + ECharts + Fabric.js
├── .env.example         # 本地演示环境变量模板（复制为 .env）
└── docker-compose.yml   # MySQL + 后端 + 前端
```

## 环境要求

| 组件 | 版本 |
|------|------|
| JDK | 17 |
| Maven | 3.9+ |
| Node.js | 18+ |
| MySQL | 8.0+ |

## 样本工作台

登录后，在同一套 VisionQC 的左侧菜单打开「样本工作台」，可查看 120 张公开 VisA 样本，并切换到「正确率盲测」。图库 6 类、60 张正常、60 张缺陷；盲测只衡量本次人工判定，不等于审核通过率、模型准确率或生产良率。样本只读，不会写入客户批次。

Docker Compose 会把根目录的 release-samples 只读挂载到后端。用 Maven 单独启动时，请把环境变量 VQC_SAMPLE_DIR 指向仓库的 release-samples 目录。样本由 Amazon Science 发布，已缩放、重编码并清除原始元数据；来源和 CC BY 4.0 声明见 release-samples/ATTRIBUTION.txt。


## 快速启动

### 方式一：Docker 一键部署（推荐）

```powershell
# 首次运行复制环境变量模板，并按需修改密码
Copy-Item .env.example .env
# 编辑 .env 后启动
docker compose up -d --build
```

启动后：

| 服务 | 地址 | 说明 |
|------|------|------|
| 前端 | http://localhost | Nginx 托管 + /api 反代（同源，Session 认证） |
| 后端 | http://localhost:18080 | Swagger: /swagger-ui.html |
| MySQL | localhost:3307 | root / `${MYSQL_ROOT_PASSWORD}`，业务库 vqc（用户 `${MYSQL_APP_USER}`） |

> 宿主 18080/3307 避开常见的本地 8080/3306 端口。
> 常用命令：`docker compose ps` 看状态、`docker compose logs -f backend` 看日志、`docker compose down` 停止（数据保留在卷 vqc-mysql-data）。

### 方式二：本地开发运行

#### 1. 初始化数据库（一次性）

```powershell
mysql -uroot -p
# 输入密码后执行：
CREATE DATABASE IF NOT EXISTS vqc DEFAULT CHARSET utf8mb4 COLLATE utf8mb4_unicode_ci;
```

#### 2. 启动后端（首次启动 Flyway 自动建表并种入角色；种子密码由 APP_ADMIN_PASSWORD 控制）

```powershell
cd backend
$env:DB_PASSWORD = "你的MySQL密码"
$env:APP_ADMIN_PASSWORD = "你的演示管理员密码"
mvn spring-boot:run        # http://localhost:8080，Swagger: /swagger-ui.html
```

#### 3. 启动前端

```powershell
cd frontend
npm install                # 首次
npm run dev                # http://localhost:5173，代理 /api → 8080
```

### 登录验证

浏览器打开 http://localhost → 用 `.env` / 环境变量中配置的种子账号登录（**仅本地演示**，不要暴露到公网）：

| 账号 | 密码来源 | 角色 | 说明 |
|------|----------|------|------|
| admin | `APP_ADMIN_PASSWORD` | ADMIN | 设备/批次/图片上传 |
| inspector01 | `APP_INSPECTOR_PASSWORD` | INSPECTOR | 质检员，画框标注 |
| reviewer01 | `APP_REVIEWER_PASSWORD` | REVIEWER | 审核员 |
| reviewer02 | `APP_REVIEWER_PASSWORD` | REVIEWER | 第二审核员（并发演示） |

> 演示账号由 `APP_SEED_ADMIN` / `APP_SEED_DEMO` 控制。仓库不包含真实密码；生产部署请设 `APP_SEED_ADMIN=false`、`APP_SEED_DEMO=false`。

## 测试

```powershell
# 后端全部测试（单元 + 真实 MySQL 集成；需 Docker MySQL 3307 在运行）
cd backend
$env:TEST_DB_PASSWORD = "测试库密码"
mvn test

# 前端构建验证
cd frontend
npm run build
```

集成测试使用独立库 `vqc_test`（自动创建，不影响开发库 `vqc`），文件写临时目录，不污染 Docker 卷。

### 端到端回归（真实 HTTP + 容器重启持久化 + 审核闭环）

```powershell
cd <repo-root>
# 账号密码从环境变量读取；未设置时使用 .env.example 中的占位值
$env:VQC_ADMIN_PASSWORD = "change-me-admin"
$env:VQC_INSPECTOR_PASSWORD = "change-me-inspector"
$env:VQC_REVIEWER_PASSWORD = "change-me-reviewer"
# 上传/持久化回归（管理员建批次→上传→分配→标注→重启→SHA/标注持久化→重复上传幂等）
pwsh -NoProfile -File .\scripts\e2e-upload-regression.ps1
# 审核全流程（分配→标注→提交→驳回→修改→再提交→通过→历史 + 权限矩阵 + 双审核员并发）
pwsh -NoProfile -File .\scripts\e2e-review-workflow.ps1
```

覆盖：Session + CSRF、真实上传、标注归属、完整状态机、权限矩阵、审核历史、JPA 乐观锁并发（200/409）。

### 浏览器端验收（Playwright）

```powershell
cd frontend
npm ci
npx playwright install chromium
npm run test:e2e
```

真实 Chromium 里操作 Fabric 画布：框选、拖动、角点缩放、滚轮缩放、平移、保存后刷新回读、换窗口尺寸、审核预览层位置。
接口用固定夹具（`e2e/support/mock-api.ts`）返回，保证坐标断言可重复；后端落库与权限由 Java 集成测试覆盖。
失败时自动留 trace 与截图，产物在 `frontend/test-results/`（已 gitignore）。

### 持续集成

`.github/workflows/ci.yml` 在 push 与 PR 时执行两个 job：

- 后端：JDK 17 + Maven + MySQL 8.4 service，`mvn verify`
- 前端：Node 22，`npm ci` → `typecheck` → `build` → Playwright（Chromium），上传测试报告

## 功能一览

| 能力 | 说明 |
|------|------|
| 登录认证 | Session + BCrypt + 角色权限 + CSRF；登录换新 Session 防会话固定 |
| 设备/批次管理 | CRUD + 启停/关闭，逻辑删除保留历史引用 |
| 图片上传 | 单/多图、格式/大小/像素/EXIF 校验、SHA-256 批内去重、暂存→原子移动一致性、定时清理兜底 |
| 质检任务 | 图片上传自动建任务（一图一任务），管理员分配质检员 |
| 缺陷标注 | Fabric.js 矩形标注：缩放/平移/画框/编辑/删除/类别/备注/保存/刷新恢复；归一化坐标 DECIMAL(8,6) |
| 审核工作流 | NEW→ASSIGNED→IN_PROGRESS→SUBMITTED→APPROVED 状态机，驳回回流重标，非法转换 409 |
| 并发控制 | JPA @Version 乐观锁 + 显式版本比对，双审核员同审一单仅一人成功，审核历史不双写 |
| 审核追溯 | review_records 只增表，每次流转记操作者/前后状态/意见/版本，前端时间线展示 |
| 质量统计 | 概览指标、缺陷类别分布、每日趋势（口径见 docs/03），ECharts 看板 |

## 核心设计速览

- **认证**：Session 方案（单体部署不需要 JWT，理由见 SecurityConfig 注释）
- **并发审核**：`inspection_tasks.version` + JPA `@Version`，冲突返回 HTTP 409
- **状态机**：`NEW→ASSIGNED→IN_PROGRESS→SUBMITTED→APPROVED`，驳回走 `REJECTED→IN_PROGRESS`，非法转换由 `TaskStatus` 枚举集中拒绝
- **图片一致性**：文件与元数据分离，服务端 UUID 文件名 + SHA-256 批内去重，暂存/原子 rename 补偿
- **坐标**：归一化 DECIMAL(8,6) 存储，缩放不漂移

详细设计与取舍：`docs/02-数据库设计.md`、`docs/03-状态机与审核流程.md`、`docs/06-设计取舍与实现说明.md`
